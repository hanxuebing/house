import { runDeployCli } from './deploy.mjs';

await runDeployCli(process.argv.slice(2), {
  defaultTarget: 'admin',
  scriptName: 'deploy/self-hosted/deploy-admin.mjs',
});
