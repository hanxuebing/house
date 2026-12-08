import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  rmdirSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const serverScript = fileURLToPath(new URL('./deploy-app.sh', import.meta.url));
const server = 'root@211.101.246.225';
const deployDirectory = '/www/district17-house';
const site = 'https://asi.antnest.top';
const sshOptions = [
  '-o',
  'BatchMode=yes',
  '-o',
  'StrictHostKeyChecking=yes',
  '-o',
  'ConnectTimeout=10',
  '-o',
  'ServerAliveInterval=15',
];
const gameContainer = 'district17-house-app-1';
const adminContainer = 'district17-content-admin-1';
const mysqlContainer = 'district17-content-mysql-1';
const revisionLabel = '{{index .Config.Labels "org.opencontainers.image.revision"}}';
const shaPattern = /^[0-9a-f]{40}$/;

function run(program, args, { capture = false, cwd = repo, shell = false } = {}) {
  const result = spawnSync(program, args, {
    cwd,
    shell,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${program} failed (${result.signal ?? result.status}).`);
  }
  return capture ? result.stdout.trim() : undefined;
}

function readRemoteHeads() {
  const output = run(
    'git',
    ['ls-remote', '--heads', 'origin', 'refs/heads/dev', 'refs/heads/master'],
    { capture: true },
  );
  const heads = Object.fromEntries(
    output.split('\n').map((line) => {
      const [sha, ref] = line.trim().split(/\s+/);
      return [ref, sha];
    }),
  );
  const dev = heads['refs/heads/dev'];
  const master = heads['refs/heads/master'];
  if (!shaPattern.test(dev) || !shaPattern.test(master)) {
    throw new Error('Cannot resolve origin/dev and origin/master.');
  }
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

async function checkPublicAdmin() {
  const content = await fetch(`${site}/api/content`, { signal: AbortSignal.timeout(15000) });
  if (!content.ok) {
    throw new Error(`Public content API check failed (HTTP ${content.status}).`);
  }
  await content.body?.cancel();
  const login = await fetch(`${site}/admin/login`, { signal: AbortSignal.timeout(15000) });
  if (!login.ok || !login.headers.get('content-type')?.includes('text/html')) {
    throw new Error(`Public admin login check failed (HTTP ${login.status}).`);
  }
  await login.body?.cancel();
}

export async function deploy({ preview = false, forceBootstrap = false, target = 'all' } = {}) {
  const deployGame = target === 'all' || target === 'game';
  const deployAdmin = target === 'all' || target === 'admin';
  const targetContainers =
    target === 'game'
      ? [gameContainer]
      : target === 'admin'
        ? [adminContainer, mysqlContainer]
        : [gameContainer, adminContainer, mysqlContainer];
  const primaryContainer = target === 'admin' ? adminContainer : gameContainer;

  const heads = readRemoteHeads();
  const filters = targetContainers.map((name) => `--filter 'name=^/${name}$'`).join(' ');
  const existing = run(
    'ssh',
    [...sshOptions, server, `docker ps -a ${filters} --format '{{.Names}}'`],
    { capture: true },
  )
    .split(/\r?\n/)
    .filter(Boolean);

  const bootstrap = forceBootstrap || !existing.includes(primaryContainer);
  let production = 'bootstrap';
  if (bootstrap) {
    if (existing.length) {
      throw new Error('A production application or database container already exists.');
    }
    const adminCheck = deployAdmin
      ? ' && test -s compose.admin.yaml && test -s secrets/mysql_password && test -s secrets/mysql_root && test -s secrets/admin_initial'
      : '';
    run('ssh', [
      ...sshOptions,
      server,
      `cd ${deployDirectory} && test -s release.env${adminCheck} && /www/nginx/public/cutover-readiness.sh`,
    ]);
  } else {
    production = run(
      'ssh',
      [...sshOptions, server, `docker inspect --format '${revisionLabel}' ${primaryContainer}`],
      { capture: true },
    );
    if (!shaPattern.test(production)) {
      throw new Error('The production container has no valid Git revision.');
    }
  }
  console.log(`origin/dev ${heads.dev}\norigin/master ${heads.master}\nProduction ${production}`);
  if (preview) {
    if (bootstrap) {
      console.log(
        'The production gateway and host files are ready for bootstrap. Preview complete.',
      );
      return;
    }
    if (deployGame) {
      await checkPublicSite();
      console.log('Public homepage and API are healthy. Preview complete.');
    } else {
      await checkPublicAdmin();
      console.log('Public admin and content API are healthy. Preview complete.');
    }
    return;
  }

  const mergeState = spawnSync('git', ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], {
    cwd: repo,
    stdio: 'ignore',
  });
  if (mergeState.status === 0) {
    throw new Error('Resolve the existing merge in the repository before deploying.');
  }
  if (mergeState.status !== 1) {
    throw mergeState.error ?? new Error('Cannot check the repository merge state.');
  }

  run('git', ['fetch', 'origin']);
  const dev = run('git', ['rev-parse', 'refs/remotes/origin/dev'], { capture: true });
  const master = run('git', ['rev-parse', 'refs/remotes/origin/master'], { capture: true });
  console.log(`Preparing ${target} release from origin/dev ${dev}.`);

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
      run('git', ['diff', '--name-status', '--exit-code', master, 'HEAD', '--', '.finerwork'], {
        cwd: worktree,
      });
    } catch (error) {
      keepWorktree = true;
      throw new Error(
        `Review the merge and master deployment files in ${worktree}. ${error.message}`,
      );
    }

    const release = run('git', ['rev-parse', 'HEAD'], { cwd: worktree, capture: true });
    if (!shaPattern.test(release)) throw new Error('Cannot resolve the release commit.');
    if (deployAdmin && !existsSync(join(worktree, 'backend', 'admin', 'Dockerfile'))) {
      throw new Error(
        'The merged release does not include backend/admin/Dockerfile. Push the intended version to origin/dev before deploying.',
      );
    }
    if (!bootstrap) {
      run('git', ['merge-base', '--is-ancestor', production, release], { cwd: worktree });
    }
    if (release === production) {
      if (deployGame) await checkPublicSite();
      if (deployAdmin) await checkPublicAdmin();
      console.log(`Already deployed ${release} (${target}) at ${site}.`);
      return;
    }

    const localStoreDir = join(repo, '.cache', 'pnpm-store');
    const localCacheDir = join(repo, '.cache', 'pnpm');
    const runPnpm = (commandArgs) => {
      if (process.platform === 'win32') {
        const quoted = commandArgs
          .map((arg) => (/[\s"]/.test(arg) ? `"${arg.replaceAll('"', '\\"')}"` : arg))
          .join(' ');
        run(`pnpm ${quoted}`, [], { cwd: worktree, shell: true });
      } else {
        run('pnpm', commandArgs, { cwd: worktree });
      }
    };

    const baseInstallArgs = ['install', '--frozen-lockfile'];
    if (existsSync(localStoreDir)) baseInstallArgs.push('--store-dir', localStoreDir);
    if (existsSync(localCacheDir)) baseInstallArgs.push('--cache-dir', localCacheDir);
    if (existsSync(localStoreDir)) {
      try {
        runPnpm([...baseInstallArgs, '--offline']);
      } catch {
        runPnpm([...baseInstallArgs, '--prefer-offline']);
      }
    } else {
      runPnpm(baseInstallArgs);
    }

    const pnpmCommands =
      target === 'game'
        ? [['run', 'test:shared'], ['run', 'test:game'], ['run', 'build:game']]
        : target === 'admin'
          ? [['run', 'test:shared'], ['run', 'test:admin'], ['run', 'build:admin']]
          : [['test'], ['run', 'build']];

    for (const commandArgs of pnpmCommands) {
      runPnpm(commandArgs);
    }
    if (deployAdmin) {
      run('go', ['test', '-tags=nomsgpack', './...'], {
        cwd: join(worktree, 'backend', 'admin'),
      });
    }

    run('git', ['archive', '--format=tar.gz', `--output=${archive}`, release], { cwd: worktree });
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(archive)) hash.update(chunk);
    const archiveHash = hash.digest('hex');
    writeFileSync(uploadScript, readFileSync(serverScript, 'utf8').replace(/\r\n/g, '\n'));

    if (readRemoteHeads().dev !== dev) {
      throw new Error('origin/dev advanced during validation. Run the deployment again.');
    }
    run('git', ['push', 'origin', `${release}:refs/heads/master`], { cwd: worktree });
    if (readRemoteHeads().master !== release) {
      throw new Error('origin/master moved before deployment.');
    }

    run('ssh', [
      ...sshOptions,
      server,
      `install -d -m 0700 ${deployDirectory}/build && mkdir -m 0700 -- ${stage}`,
    ]);
    uploadedStage = true;
    run('scp', [...sshOptions, archive, uploadScript, `${server}:${stage}/`]);
    if (readRemoteHeads().master !== release) {
      throw new Error('origin/master moved during upload.');
    }
    serverStarted = true;
    run('ssh', [
      ...sshOptions,
      server,
      `bash ${stage}/deploy-app.sh ${deployDirectory} ${runId} ${release} ${production} ${archiveHash} ${target}`,
    ]);

    if (deployGame) {
      const deployed = run(
        'ssh',
        [...sshOptions, server, `docker inspect --format '${revisionLabel}' ${gameContainer}`],
        { capture: true },
      );
      if (deployed !== release) {
        throw new Error(`Expected production revision ${release}, found ${deployed}.`);
      }
    }
    if (deployAdmin) {
      const admin = run(
        'ssh',
        [...sshOptions, server, `docker inspect --format '${revisionLabel}' ${adminContainer}`],
        { capture: true },
      );
      if (admin !== release) {
        throw new Error(`Expected admin revision ${release}, found ${admin}.`);
      }
    }
    try {
      if (deployGame) await checkPublicSite();
      if (deployAdmin) await checkPublicAdmin();
    } catch (error) {
      throw new Error(
        `Server deployed ${release}; the public check from this computer failed. ${error.message}`,
      );
    }
    console.log(`Deployed ${release} (${target}) to ${site}.`);
  } finally {
    if (uploadedStage && !serverStarted) {
      try {
        run('ssh', [
          ...sshOptions,
          server,
          `rm -f -- ${stage}/source.tar.gz ${stage}/deploy-app.sh && rmdir -- ${stage}`,
        ]);
      } catch (error) {
        console.warn(`Could not remove the incomplete upload at ${stage}. ${error.message}`);
      }
    }
    if (!keepWorktree && existsSync(worktree)) {
      try {
        if (realpathSync(worktree) !== worktree) throw new Error('Worktree path changed.');
        for (const rel of [
          'node_modules',
          'shared/survival-engine/node_modules',
          'frontend/game/node_modules',
          'frontend/admin/node_modules',
          'backend/game/node_modules',
        ]) {
          rmSync(join(worktree, rel), { recursive: true, force: true });
        }
        run('git', ['worktree', 'remove', '--force', worktree]);
      } catch (error) {
        console.warn(`Temporary worktree retained at ${worktree}. ${error.message}`);
      }
    }
    rmSync(archive, { force: true });
    rmSync(uploadScript, { force: true });
    if (!readdirSync(temp).length) rmdirSync(temp);
  }
}

export async function runDeployCli(
  rawArgs = process.argv.slice(2),
  { defaultTarget = 'all', scriptName = 'deploy/self-hosted/deploy.mjs' } = {},
) {
  const allowTargetFlag = defaultTarget === 'all';
  const usage = allowTargetFlag
    ? `Usage: node ${scriptName} [--dry-run] [--bootstrap] [--target=all|game|admin]`
    : `Usage: node ${scriptName} [--dry-run] [--bootstrap]`;

  try {
    if (rawArgs.length === 1 && rawArgs[0] === '--help') {
      console.log(`${usage}\nDeploy ASI production (${defaultTarget}) at ${site}.`);
      return;
    }
    let target = defaultTarget;
    let preview = false;
    let forceBootstrap = false;
    const seen = new Set();

    for (const arg of rawArgs) {
      if (seen.has(arg)) throw new Error(usage);
      seen.add(arg);
      if (arg === '--dry-run') {
        preview = true;
      } else if (arg === '--bootstrap') {
        forceBootstrap = true;
      } else if (
        allowTargetFlag &&
        (arg === '--target=all' || arg === '--target=game' || arg === '--target=admin')
      ) {
        target = arg.slice('--target='.length);
      } else {
        throw new Error(usage);
      }
    }

    await deploy({ preview, forceBootstrap, target });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  await runDeployCli();
}
