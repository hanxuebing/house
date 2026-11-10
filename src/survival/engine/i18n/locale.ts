export type Locale = 'zh-Hans' | 'en';
export type LocaleInput = Locale | 'zh_cn';
export const LANGUAGE_STORAGE_KEY = 'district17-survival-language';

export function normalizeLocale(value?: string | null): Locale {
  return /^en(?:-|$)/i.test(value ?? '') ? 'en' : 'zh-Hans';
}

export function readLocale(view?: Window | null): Locale {
  const requested = new URLSearchParams(view?.location.search).get('lang');
  try { return normalizeLocale(view?.localStorage.getItem(LANGUAGE_STORAGE_KEY) ?? requested); }
  catch { return normalizeLocale(requested); }
}
