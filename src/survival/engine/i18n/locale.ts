import { extraLanguages } from './publication.js';

export type Locale = string;
export type LocaleInput = Locale;
export const LANGUAGE_STORAGE_KEY = 'district17-survival-language';

export function normalizeLocale(value?: string | null): Locale {
  if (value && extraLanguages.has(value)) return value;
  return /^en(?:-|$)/i.test(value ?? '') ? 'en' : 'zh-Hans';
}

export function readLocale(view?: Window | null): Locale {
  const requested = new URLSearchParams(view?.location.search).get('lang');
  try { return normalizeLocale(view?.localStorage.getItem(LANGUAGE_STORAGE_KEY) ?? requested); }
  catch { return normalizeLocale(requested); }
}
