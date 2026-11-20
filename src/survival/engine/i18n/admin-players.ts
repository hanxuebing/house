import english from './locales/en/admin-players.js';
import simplifiedChinese from './locales/zh-Hans/admin-players.js';
import { formatTermReferences } from '../terminology.js';

export type AdminPlayerMessageId = keyof typeof simplifiedChinese;
const messages: Record<'zh-Hans' | 'en', Record<AdminPlayerMessageId, string>> = { 'zh-Hans': simplifiedChinese, en: english };

export function adminPlayerMessage(locale: keyof typeof messages, id: AdminPlayerMessageId, value?: string | number): string {
  return formatTermReferences(messages[locale][id], locale).replace('{0}', () => value?.toString() ?? '{0}');
}
