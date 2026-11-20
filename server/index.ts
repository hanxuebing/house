import { createHouseServer } from './app.js';

const apiOnly = process.argv.includes('--api-only');
const port = Number(process.env.PORT ?? (apiOnly ? 4178 : 4177));
const host = process.env.HOST ?? '127.0.0.1';
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const internalAdmin = process.env.DISTRICT17_INTERNAL_ADMIN === '1' ? new URL('http://admin:4180') : undefined;
const server = createHouseServer({ apiOnly, internalAdmin });
server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE' ? `端口 ${port} 已被使用，请修改 PORT。` : '服务未能启动。');
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log(apiOnly ? `Jev 本地接口：http://${host}:${port}/api/health` : `12号线高+园站 Vue：http://${host}:${port}/`);
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
