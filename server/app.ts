import http from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createLegacyApi, type LegacyApiOptions } from './legacy-api.mjs';

export interface HouseServerOptions extends LegacyApiOptions {
  apiOnly?: boolean;
  staticRoot?: string;
  internalAdmin?: URL;
}

const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function inside(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function status(res: http.ServerResponse, code: number, message: string): void {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(message);
}

function proxyHeaders(headers: http.IncomingHttpHeaders): http.OutgoingHttpHeaders {
  const excluded = new Set([
    'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection',
    'te', 'trailer', 'transfer-encoding', 'upgrade', 'forwarded', 'expect',
    ...(headers.connection?.toLowerCase().split(',').map(name => name.trim()) ?? []),
  ]);
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !excluded.has(name) && !name.startsWith('x-forwarded-')));
}

async function forwardInternalAdmin(req: http.IncomingMessage, res: http.ServerResponse, target: URL): Promise<void> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > 32768) {
        res.writeHead(413, { Connection: 'close' }).end();
        return;
      }
      chunks.push(chunk);
    }
  } catch {
    return;
  }
  if (res.destroyed) return;

  const headers = proxyHeaders(req.headers);
  headers['content-length'] = size;
  const upstream = http.request(target, { path: req.url, method: req.method, headers }, response => {
    if (res.destroyed) {
      response.destroy();
      return;
    }
    res.writeHead(response.statusCode ?? 502, proxyHeaders(response.headers));
    response.on('error', () => res.destroy());
    response.pipe(res);
  });
  upstream.setTimeout(60_000, () => upstream.destroy());
  upstream.on('error', () => {
    if (res.destroyed) return;
    if (res.headersSent) res.destroy();
    else res.writeHead(502).end();
  });
  res.on('close', () => { if (!res.writableFinished) upstream.destroy(); });
  upstream.end(Buffer.concat(chunks, size));
}

/** The original rules and Jev request validation remain in the pinned legacy handler. */
export function createHouseServer(options: HouseServerOptions = {}): http.Server {
  const { apiOnly = false, staticRoot, internalAdmin, ...apiOptions } = options;
  const root = path.resolve(staticRoot ?? fileURLToPath(new URL('../dist/', import.meta.url)));
  const api = createLegacyApi(apiOptions);

  return http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-House-Runtime', 'vue3-ts-phaser');

    let pathname: string;
    try {
      pathname = decodeURIComponent((req.url ?? '/').split('?')[0]!);
    } catch {
      status(res, 400, 'Malformed URL');
      return;
    }
    // Validate before URL normalization, including Windows separators and drive paths.
    if (!pathname.startsWith('/') || /[\0\\:]/.test(pathname) || pathname.split('/').some(part => part === '.' || part === '..')) {
      status(res, 403, 'Forbidden');
      return;
    }

    if (pathname === '/api/health' || pathname === '/api/decision') {
      api.emit('request', req, res);
      return;
    }
    if (!apiOnly && internalAdmin) {
      if (pathname === '/admin') {
        res.writeHead(308, { Location: '/admin/' }).end();
        return;
      }
      if (pathname.startsWith('/admin/') || pathname === '/api/content' || pathname === '/api/player-entry') {
        await forwardInternalAdmin(req, res, internalAdmin);
        return;
      }
    }
    if (pathname.startsWith('/api/') || pathname === '/api' || apiOnly) {
      status(res, 404, 'Not found');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      status(res, 405, 'Method not allowed');
      return;
    }

    try {
      const realRoot = await realpath(root);
      let file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!inside(root, file)) {
        status(res, 403, 'Forbidden');
        return;
      }
      let info = await stat(file).catch(() => null);
      // Missing JS, textures and other assets must stay 404 rather than become HTML.
      if (!info?.isFile() && !path.extname(pathname) && req.headers.accept?.includes('text/html')) {
        file = path.join(root, 'index.html');
        info = await stat(file).catch(() => null);
      }
      if (!info?.isFile()) {
        status(res, 404, 'Not found');
        return;
      }
      const realFile = await realpath(file);
      if (!inside(realRoot, realFile)) {
        status(res, 403, 'Forbidden');
        return;
      }
      const contentType = mime[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
      if (contentType.startsWith('image/') || pathname === '/survival/css/dark.css' || pathname.startsWith('/survival/assets/audio/')) {
        const version = `"${info.size.toString(16)}-${info.mtimeMs.toString(16)}"`;
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.setHeader('ETag', `W/${version}`);
        const validators = req.headers['if-none-match']?.trim();
        if (validators === '*' || validators?.split(',').some(tag => tag.trim().replace(/^W\//, '') === version)) {
          res.writeHead(304).end();
          return;
        }
      } else if (/^\/assets\/[^/]+-[\w-]{8}\.(?:js|css)$/.test(pathname)) {
        // Vite includes the content hash in the filenames of its generated bundles.
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': info.size,
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = createReadStream(realFile);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    } catch {
      if (!res.headersSent) status(res, 503, 'Build not available. Run the build command first.');
      else res.destroy();
    }
  });
}
