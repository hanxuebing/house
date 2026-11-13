import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';

const staticFile = /\.(?:css|gif|ico|jpe?g|js|json|mjs|mp3|mp4|ogg|png|svg|ttf|wav|webm|webp|woff2?)$/i;

export function assetCacheBuild(): Plugin {
  return {
    name: 'survival-asset-cache',
    apply: 'build',
    async writeBundle(options) {
      const output = options.dir!;
      const manifest: Record<string, string> = {};
      const files = (await readdir(output, { recursive: true, withFileTypes: true }))
        .filter(file => file.isFile() && staticFile.test(file.name))
        .map(file => path.relative(output, path.join(file.parentPath, file.name)).split(path.sep).join('/'))
        .filter(file => file.startsWith('assets/') || file.startsWith('survival/'))
        .sort();
      for (const file of files) {
        const contents = await readFile(path.join(output, file));
        const url = '/' + file.split('/').map(encodeURIComponent).join('/');
        manifest[url] = createHash('sha256').update(contents).digest('hex');
      }
      const worker = await readFile(new URL('./asset-cache-worker.js', import.meta.url), 'utf8');
      const versions = JSON.stringify(manifest);
      const release = createHash('sha256').update(versions).update(worker).digest('hex');
      const htmlPath = path.join(output, 'index.html');
      const html = await readFile(htmlPath, 'utf8');
      await Promise.all([
        writeFile(path.join(output, 'asset-cache-worker.js'), 'const assetVersions = ' + versions + ';\n' + worker),
        writeFile(htmlPath, html.replace('</head>', `  <meta name="asset-cache-release" content="${release}">\n</head>`)),
      ]);
    },
  };
}
