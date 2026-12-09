import { runDeployCli } from './deploy.mjs';

await runDeployCli(process.argv.slice(2), {
  defaultTarget: 'game',
  scriptName: 'deploy/self-hosted/deploy-game.mjs',
});
