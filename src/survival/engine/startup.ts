import type { Locale } from './i18n/locale.js';
import { publishedText } from './i18n/publication.js';
import english from './i18n/locales/en/shell.js';
import englishUi from './i18n/locales/en/ui.js';
import simplifiedChinese from './i18n/locales/zh-Hans/shell.js';
import simplifiedChineseUi from './i18n/locales/zh-Hans/ui.js';
import type { NativeState } from './types.js';

export { LANGUAGE_STORAGE_KEY, readLocale } from './i18n/locale.js';
export { extraLanguages, loadPublishedContent, publicationAvailable } from './i18n/publication.js';
export { term } from './terminology.js';

export const SAVE_STORAGE_KEY = 'district17-survival-state-v1';

export function readSavedGame(view: Pick<Window, 'localStorage'>): NativeState | undefined {
  try {
    const saved = JSON.parse(view.localStorage.getItem(SAVE_STORAGE_KEY) ?? 'null');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
  } catch { /* Storage can be unavailable or contain invalid JSON. */ }
}

const startupLabels = {
  en: { ...englishUi, ...english },
  'zh-Hans': { ...simplifiedChineseUi, ...simplifiedChinese },
};

export function startupMessage(locale: Locale, id: keyof typeof startupLabels['zh-Hans']): string {
  return publishedText(locale, id, startupLabels[locale === 'en' ? 'en' : 'zh-Hans'][id]);
}
