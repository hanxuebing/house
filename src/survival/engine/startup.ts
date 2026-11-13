import { readLocale, type Locale } from './i18n/locale.js';
import english from './i18n/locales/en/shell.js';
import simplifiedChinese from './i18n/locales/zh-Hans/shell.js';

export { readLocale };

export function startupMessage(locale: Locale, id: keyof typeof simplifiedChinese): string {
  return (locale === 'en' ? english : simplifiedChinese)[id];
}
