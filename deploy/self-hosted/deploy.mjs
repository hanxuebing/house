import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const serverScript = fileURLToPath(new URL('./deploy-app.sh', import.meta.url));
const server = 'root@211.101.246.225';
const deployDirectory = '/www/district17-house';
const site = 'https://asi.antnest.top';
const sshOptions = ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=10', '-o', 'ServerAliveInterval=15'];
const gameContainer = 'district17-house-app-1';
const productionContainers = [gameContainer, 'district17-content-admin-1', 'district17-content-mysql-1'];
const revisionLabel = '{{index .Config.Labels "org.opencontainers.image.revision"}}';
const shaPattern = /^[0-9a-f]{40}$/;
const usage = 'Usage: node deploy/self-hosted/deploy.mjs [--dry-run] [--bootstrap]';

function run(program, args, { capture = false, cwd = repo, shell = false } = {}) {
  const result = spawnSync(program, args, {
    cwd, shell, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${program} failed (${result.signal ?? result.status}).`);
  }
  return capture ? result.stdout.trim() : undefined;
}

function readRemoteHeads() {
  const output = run('git', ['ls-remote', '--heads', 'origin', 'refs/heads/dev', 'refs/heads/master'], { capture: true });
  const heads = Object.fromEntries(output.split('\n').map((line) => {
    const [sha, ref] = line.trim().split(/\s+/);
    return [ref, sha];
  }));
  const dev = heads['refs/heads/dev'];
  const master = heads['refs/heads/master'];
  if (!shaPattern.test(dev) || !shaPattern.test(master)) throw new Error('Cannot resolve origin/dev and origin/master.');
  return { dev, master };
}

async function checkPublicSite() {
  const home = await fetch(`${site}/`, { signal: AbortSignal.timeout(15000) });
  if (!home.ok || !home.headers.get('content-type')?.includes('text/html')) {
    throw new Error(`Public homepage check failed (HTTP ${home.status}).`);
  }
  await home.body?.cancel();
  const health = await fetch(`${site}/api/health`, { signal: AbortSignal.timeout(15000) });
  if (!health.ok || (await health.json()).ok !== true) {
    throw new Error(`Public API check failed (HTTP ${health.status}).`);
  }
}

async function deploy(preview, forceBootstrap) {
  const heads = readRemoteHeads();
  const filters = productionContainers.map((name) => `--filter 'name=^/${name}$'`).join(' ');
  const existing = run('ssh', [...sshOptions, server, `docker ps -a ${filters} --format '{{.Names}}'`], { capture: true })
    .split(/\r?\n/).filter(Boolean);
  const bootstrap = forceBootstrap || !existing.includes(gameContainer);
  let production = 'bootstrap';
  if (bootstrap) {
    if (existing.length) throw new Error('A production application or database container already exists.');
    run('ssh', [...sshOptions, server, `cd ${deployDirectory} && test -s release.env && test -s compose.admin.yaml && test -s secrets/mysql_password && test -s secrets/mysql_root && test -s secrets/admin_initial && /www/nginx/public/cutover-readiness.sh`]);
  } else {
    production = run('ssh', [...sshOptions, server, `docker inspect --format '${revisionLabel}' ${gameContainer}`], { capture: true });
    if (!shaPattern.test(production)) throw new Error('The production container has no valid Git revision.');
  }
  console.log(`origin/dev ${heads.dev}\norigin/master ${heads.master}\nProduction ${production}`);
  if (preview) {
    if (bootstrap) {
      console.log('The production gateway and host files are ready for bootstrap. Preview complete.');
      return;
    }
    await checkPublicSite();
    console.log(`Public homepage and API are healthy. Preview complete.`);
    return;
  }

  const mergeState = spawnSync('git', ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { cwd: repo, stdio: 'ignore' });
  if (mergeState.status === 0) throw new Error('Resolve the existing merge in the repository before deploying.');
  if (mergeState.status !== 1) throw mergeState.error ?? new Error('Cannot check the repository merge state.');

  run('git', ['fetch', 'origin']);
  const dev = run('git', ['rev-parse', 'refs/remotes/origin/dev'], { capture: true });
  const master = run('git', ['rev-parse', 'refs/remotes/origin/master'], { capture: true });
  console.log(`Preparing release from origin/dev ${dev}.`);

  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'district17-release-')));
  const worktree = join(temp, 'source');
  const archive = join(temp, 'source.tar.gz');
  const uploadScript = join(temp, 'deploy-app.sh');
  const runId = randomUUID().replaceAll('-', '');
  const stage = `${deployDirectory}/build/deploy-${runId}`;
  let keepWorktree = false;
  let uploadedStage = false;
  let serverStarted = false;
  try {
    run('git', ['worktree', 'add', '--detach', worktree, master]);
    try {
      run('git', ['merge', '--no-ff', '--no-edit', dev], { cwd: worktree });
      run('git', ['diff', '--name-status', '--exit-code', master, 'HEAD', '--', 'Dockerfile', '.dockerignore', '.finerwork'], { cwd: worktree });
    } catch (error) {
      keepWorktree = true;
      throw new Error(`Review the merge and master deployment files in ${worktree}. ${error.message}`);
    }

    const release = run('git', ['rev-parse', 'HEAD'], { cwd: worktree, capture: true });
    if (!shaPattern.test(release)) throw new Error('Cannot resolve the release commit.');
    if (!existsSync(join(worktree, 'server', 'admin', 'Dockerfile'))) {
      throw new Error('The merged release does not include the content admin. Push the intended version to origin/dev before deploying.');
    }
    if (!bootstrap) run('git', ['merge-base', '--is-ancestor', production, release], { cwd: worktree });
    if (release === production) {
      await checkPublicSite();
      console.log(`Already deployed ${release} at ${site}.`);
      return;
    }

    // Windows pnpm is usually a .cmd shim. Only fixed command text enters that shell.
    for (const command of ['install --frozen-lockfile', 'test', 'run build']) {
      if (process.platform === 'win32') run(`pnpm ${command}`, [], { cwd: worktree, shell: true });
      else run('pnpm', command.split(' '), { cwd: worktree });
    }
    run('go', ['test', '-tags=nomsgpack', './...'], { cwd: join(worktree, 'server', 'admin') });
    run('git', ['archive', '--format=tar.gz', `--output=${archive}`, release], { cwd: worktree });
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(archive)) hash.update(chunk);
    const archiveHash = hash.digest('hex');
    writeFileSync(uploadScript, readFileSync(serverScript, 'utf8').replace(/\r\n/g, '\n'));

    if (readRemoteHeads().dev !== dev) throw new Error('origin/dev advanced during validation. Run the deployment again.');
    run('git', ['push', 'origin', `${release}:refs/heads/master`], { cwd: worktree });
    if (readRemoteHeads().master !== release) throw new Error('origin/master moved before deployment.');

    run('ssh', [...sshOptions, server, `install -d -m 0700 ${deployDirectory}/build && mkdir -m 0700 -- ${stage}`]);
    uploadedStage = true;
    run('scp', [...sshOptions, archive, uploadScript, `${server}:${stage}/`]);
    if (readRemoteHeads().master !== release) throw new Error('origin/master moved during upload.');
    serverStarted = true;
    run('ssh', [...sshOptions, server, `bash ${stage}/deploy-app.sh ${deployDirectory} ${runId} ${release} ${production} ${archiveHash}`]);

    const deployed = run('ssh', [...sshOptions, server, `docker inspect --format '${revisionLabel}' ${gameContainer}`], { capture: true });
    if (deployed !== release) throw new Error(`Expected production revision ${release}, found ${deployed}.`);
    const admin = run('ssh', [...sshOptions, server, `docker inspect --format '${revisionLabel}' district17-content-admin-1`], { capture: true });
    if (admin !== release) throw new Error(`Expected admin revision ${release}, found ${admin}.`);
    try {
      await checkPublicSite();
    } catch (error) {
      throw new Error(`Server deployed ${release}; the public check from this computer failed. ${error.message}`);
    }
    console.log(`Deployed ${release} to ${site}.`);
  } finally {
    if (uploadedStage && !serverStarted) {
      try {
        run('ssh', [...sshOptions, server, `rm -f -- ${stage}/source.tar.gz ${stage}/deploy-app.sh && rmdir -- ${stage}`]);
      } catch (error) {
        console.warn(`Could not remove the incomplete upload at ${stage}. ${error.message}`);
      }
    }
    if (!keepWorktree && existsSync(worktree)) {
      try {
        if (realpathSync(worktree) !== worktree) throw new Error('Worktree path changed.');
        run('git', ['worktree', 'remove', worktree]);
      } catch (error) {
        console.warn(`Temporary worktree retained at ${worktree}. ${error.message}`);
      }
    }
    rmSync(archive, { force: true });
    rmSync(uploadScript, { force: true });
    if (!readdirSync(temp).length) rmdirSync(temp);
  }
}

try {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log(`${usage}\nDeploy ASI production at ${site}.`);
  } else {
    if (new Set(args).size !== args.length || args.some((arg) => arg !== '--dry-run' && arg !== '--bootstrap')) {
      throw new Error(usage);
    }
    await deploy(args.includes('--dry-run'), args.includes('--bootstrap'));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
