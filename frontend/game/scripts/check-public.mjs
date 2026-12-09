import { existsSync } from 'node:fs';
// Vite copies public into dist: a stale redirect would overwrite the Vue entry.
if (existsSync(new URL('../public/index.html', import.meta.url))) {
  throw new Error('public/index.html conflicts with the Vue entry. Keep index.html at the project root.');
}
