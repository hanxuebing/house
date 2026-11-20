import { readLocale, type Locale } from './i18n/locale.js';
import { publishedText } from './i18n/publication.js';
export { extraLanguages, loadPublishedContent, publicationAvailable } from './i18n/publication.js';
import english from './i18n/locales/en/shell.js';
import simplifiedChinese from './i18n/locales/zh-Hans/shell.js';
import type { NativeState } from './types.js';

export { readLocale };

export const SAVE_STORAGE_KEY = 'district17-survival-state-v1';

export function readSavedGame(view: Pick<Window, 'localStorage'>): NativeState | undefined {
  try {
    const saved = JSON.parse(view.localStorage.getItem(SAVE_STORAGE_KEY) ?? 'null');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
  } catch { /* Storage can be unavailable or contain invalid JSON. */ }
}

export function startupMessage(locale: Locale, id: keyof typeof simplifiedChinese): string {
  return publishedText(locale, id, (locale === 'en' ? english : simplifiedChinese)[id]);
}
