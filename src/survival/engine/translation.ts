import { legacyTerm } from './terminology.js';
import { normalizeLocale, type LocaleInput } from './i18n/locale.js';
import { localizedMessages, message, type MessageId } from './i18n/messages.js';
import legacyEventKeys from './i18n/legacy-event-keys.js';
import legacyDialogKeys from './i18n/legacy-dialog-keys.js';
import legacyFlightKeys from './i18n/legacy-flight-keys.js';
import legacyNativeLogKeys from './i18n/legacy-native-log-keys.js';
import legacyExpeditionKeys from './i18n/legacy-expedition-keys.js';
import legacyCampExtraKeys from './i18n/legacy-camp-extra-keys.js';
import legacyNativeUiKeys from './i18n/legacy-native-ui-keys.js';

const legacyKeys: Readonly<Record<string, string>> = { ...legacyNativeUiKeys, ...legacyExpeditionKeys, ...legacyCampExtraKeys, ...legacyNativeLogKeys, ...legacyEventKeys, ...legacyDialogKeys, ...legacyFlightKeys };

export function createTranslator(requestedLocale: LocaleInput = 'zh-Hans') {
  const locale = normalizeLocale(requestedLocale);
  const catalog = localizedMessages['zh-Hans'];
  return (text: string, ...values: Array<string | number>): string => {
    if (text == null) return text;
    const term = legacyTerm(text, locale);
    if (term !== undefined) return term;
    const key = Object.hasOwn(legacyKeys, text) ? legacyKeys[text] : text;
    if (Object.hasOwn(catalog, key)) return message(locale, key as MessageId, ...values);
    return values.length ? text.replace(/\{(\d+)\}/g, (_token, position) => String(values[Number(position)])) : text;
  };
}
