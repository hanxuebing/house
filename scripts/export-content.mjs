import { readdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = new URL('../shared/survival-engine/dist/i18n/locales/', import.meta.url);
const entries = [];
const seen = new Set();
for (const file of (await readdir(new URL('zh-Hans/', root))).filter(file => file.endsWith('.js')).sort()) {
  const group = file.slice(0, -3);
  const [zh, en] = await Promise.all(['zh-Hans', 'en'].map(async locale =>
    (await import(new URL(locale + '/' + file, root))).default));
  for (const [key, chinese] of Object.entries(zh)) {
    const id = (group === 'terms' ? 'term:' : group === 'item-help' ? 'help:' : '') + key;
    if (seen.has(id) || typeof en[key] !== 'string') throw Error('Invalid catalog entry ' + id);
    seen.add(id);
    entries.push({id, group: group === 'terms' ? 'terms/' + key.split('.')[0] : group, defaults: {'zh-Hans': chinese, en: en[key]}});
  }
}
await writeFile(pathToFileURL(resolve(process.argv[2])), JSON.stringify(entries));
