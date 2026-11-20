import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../deploy/self-hosted/deploy.mjs', import.meta.url));
const revision = 'a'.repeat(40);
const game = 'district17-house-app-1';

test('self-hosted distribution contains the production deployer only', () => {
  const folder = new URL('../deploy/self-hosted/', import.meta.url);
  assert.ok(existsSync(new URL('deploy-app.sh', folder)));
  assert.ok(!existsSync(new URL('internal-up.sh', folder)), 'internal deployment entry point is still shipped');
  assert.ok(!existsSync(new URL('compose.internal.yaml', folder)), 'internal Compose overlay is still shipped');
});

function preview(containers, ...args) {
  const preload = `
    import { createRequire, syncBuiltinESMExports } from 'node:module';
    const commands = createRequire(process.cwd() + '/package.json')('node:child_process');
    const containers = ${JSON.stringify(containers)};
    const revision = ${JSON.stringify(revision)};
    const game = ${JSON.stringify(game)};
    const ok = (stdout = '') => ({ status: 0, stdout });
    commands.spawnSync = (program, args) => {
      if (program === 'git') {
        return ok(revision + '\\trefs/heads/dev\\n' + revision + '\\trefs/heads/master');
      }
      const command = args.at(-1);
      if (command.includes('docker ps -a')) return ok(containers.join('\\n'));
      if (command.includes('docker inspect')) {
        if (containers.includes(game)) return ok(revision);
        console.error('error: no such object: ' + game);
        return { status: 1 };
      }
      if (command.includes('cutover-readiness.sh')) return ok();
      throw new Error('Unexpected command: ' + program + ' ' + command);
    };
    syncBuiltinESMExports();
    globalThis.fetch = async (url) => url.endsWith('/api/health')
      ? Response.json({ ok: true })
      : new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } });
  `;
  const url = `data:text/javascript;base64,${Buffer.from(preload).toString('base64')}`;
  return spawnSync(process.execPath, ['--import', url, script, '--dry-run', ...args], { encoding: 'utf8' });
}

test('default deployment preflight detects an empty production stack', () => {
  const result = preview([]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Production bootstrap/);
});

test('a production database without a game container blocks bootstrap', () => {
  const result = preview(['district17-content-mysql-1']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /A production application or database container already exists/);
});

test('an existing game uses the ordinary update path and rejects explicit bootstrap', () => {
  const update = preview([game]);
  assert.equal(update.status, 0, update.stderr);
  assert.match(update.stdout, /Public homepage and API are healthy/);

  const bootstrap = preview([game], '--bootstrap');
  assert.equal(bootstrap.status, 1);
  assert.match(bootstrap.stderr, /A production application or database container already exists/);
});
