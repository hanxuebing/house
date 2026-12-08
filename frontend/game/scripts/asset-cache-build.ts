import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';
import { HELICOPTER_URL } from '../src/game/home-crash/model-url.ts';

const staticFile = /\.(?:css|gif|glb|ico|jpe?g|js|json|mjs|mp3|mp4|ogg|png|svg|ttf|wav|webm|webp|woff2?)$/i;
const manifestPath = '/asset-cache-manifest.json';

// Phaser and the vendor scripts have their own startup loaders. This list covers
// browser media and styles that otherwise load when a feature is first opened.
const browserArtwork = /^survival\/assets\/(?:combat-v1|event-scenes-v4|lin-cen|orbital-epilogue)\/[^/]+\.(?:jpe?g|png|webp)$/;
const browserFiles = [
  HELICOPTER_URL.slice(1),
  'survival/assets/audio/final-flight-v1.mp3',
  'survival/assets/audio/gameplay-bgm-wasteland-v2.mp3',
  'survival/assets/audio/lin-cen-dialog-v1.mp3',
  'survival/assets/emergency-broadcast-v2/anchor-broadcast-atlas.png',
  'survival/css/dark.css',
];

async function listStaticFiles(directory: string): Promise<string[]> {
  return (await readdir(directory, { recursive: true, withFileTypes: true }))
    .filter(file => file.isFile() && staticFile.test(file.name))
    .map(file => path.relative(directory, path.join(file.parentPath, file.name)).split(path.sep).join('/'))
    .sort();
}

const assetUrl = (file: string) => '/' + file.split('/').map(encodeURIComponent).join('/');
const preloadManifest = (files: string[]) => JSON.stringify([
  ...files.filter(file => browserArtwork.test(file)), ...browserFiles,
].map(assetUrl));

export function assetCacheBuild(): Plugin {
  return {
    name: 'survival-asset-cache',
    configureServer(server) {
      server.middlewares.use(manifestPath, async (_req, res, next) => {
        try {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(preloadManifest(await listStaticFiles(server.config.publicDir)));
        } catch (error) { next(error); }
      });
    },
    async writeBundle(options) {
      const output = options.dir!;
      const manifest: Record<string, string> = {};
      const files = (await listStaticFiles(output))
        .filter(file => file.startsWith('assets/') || file.startsWith('survival/'));
      for (const file of files) {
        const contents = await readFile(path.join(output, file));
        manifest[assetUrl(file)] = createHash('sha256').update(contents).digest('hex');
      }
      const worker = await readFile(new URL('./asset-cache-worker.js', import.meta.url), 'utf8');
      const versions = JSON.stringify(manifest);
      const startupFiles = preloadManifest(files);
      const release = createHash('sha256').update(versions).update(worker).update(startupFiles).digest('hex');
      const htmlPath = path.join(output, 'index.html');
      const html = await readFile(htmlPath, 'utf8');
      await Promise.all([
        writeFile(path.join(output, 'asset-cache-worker.js'), 'const assetVersions = ' + versions + ';\n' + worker),
        writeFile(htmlPath, html.replace('</head>', `  <meta name="asset-cache-release" content="${release}">\n  <script type="application/json" id="startup-assets">${startupFiles}</script>\n</head>`)),
      ]);
    },
  };
}
