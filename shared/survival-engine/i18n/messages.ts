import { formatTermReferences } from '../terminology.js';
import { publishedText } from './publication.js';
import type { Locale } from './locale.js';
import enUi from './locales/en/ui.js';
import zhUi from './locales/zh-Hans/ui.js';
import enSwamp from './locales/en/swamp.js';
import zhSwamp from './locales/zh-Hans/swamp.js';
import enItemHelp from './locales/en/item-help.js';
import zhItemHelp from './locales/zh-Hans/item-help.js';
import enActions from './locales/en/actions.js';
import zhActions from './locales/zh-Hans/actions.js';
import enShell from './locales/en/shell.js';
import zhShell from './locales/zh-Hans/shell.js';
import enDialogs from './locales/en/dialogs.js';
import zhDialogs from './locales/zh-Hans/dialogs.js';
import enHints from './locales/en/hints.js';
import zhHints from './locales/zh-Hans/hints.js';
import enMap from './locales/en/map.js';
import zhMap from './locales/zh-Hans/map.js';
import enStory from './locales/en/story.js';
import zhStory from './locales/zh-Hans/story.js';
import enFlight from './locales/en/flight.js';
import zhFlight from './locales/zh-Hans/flight.js';
import enCampEvents from './locales/en/camp-events.js';
import zhCampEvents from './locales/zh-Hans/camp-events.js';
import enResident from './locales/en/resident.js';
import zhResident from './locales/zh-Hans/resident.js';
import enFieldLog from './locales/en/field-log.js';
import zhFieldLog from './locales/zh-Hans/field-log.js';
import enNativeLog from './locales/en/native-log.js';
import zhNativeLog from './locales/zh-Hans/native-log.js';
import enCampScene from './locales/en/camp-scene.js';
import zhCampScene from './locales/zh-Hans/camp-scene.js';
import enResidentDialog from './locales/en/resident-dialog.js';
import zhResidentDialog from './locales/zh-Hans/resident-dialog.js';
import enExpeditionDistricts from './locales/en/expedition-districts.js';
import zhExpeditionDistricts from './locales/zh-Hans/expedition-districts.js';
import enExpeditionSites from './locales/en/expedition-sites.js';
import zhExpeditionSites from './locales/zh-Hans/expedition-sites.js';
import enExpeditionEncounters from './locales/en/expedition-encounters.js';
import zhExpeditionEncounters from './locales/zh-Hans/expedition-encounters.js';
import enCampExtraEvents from './locales/en/camp-extra-events.js';
import zhCampExtraEvents from './locales/zh-Hans/camp-extra-events.js';
import enNativeUi from './locales/en/native-ui.js';
import zhNativeUi from './locales/zh-Hans/native-ui.js';
import enEvents from './locales/en/events.js';
import zhEvents from './locales/zh-Hans/events.js';
import enEngine from './locales/en/engine.js';
import zhEngine from './locales/zh-Hans/engine.js';
import enNativeMenu from './locales/en/native-menu.js';
import zhNativeMenu from './locales/zh-Hans/native-menu.js';
import enLinCen from './locales/en/lin-cen.js';
import zhLinCen from './locales/zh-Hans/lin-cen.js';

const chineseMessages = {
  ...zhEvents, ...zhEngine, ...zhNativeMenu,
  ...zhUi, ...zhSwamp, ...zhActions, ...zhShell, ...zhDialogs,
  ...zhHints, ...zhMap, ...zhStory, ...zhFlight, ...zhCampEvents,
  ...zhResident, ...zhFieldLog, ...zhNativeLog, ...zhCampScene, ...zhResidentDialog, ...zhLinCen,
  ...zhExpeditionDistricts, ...zhExpeditionSites, ...zhExpeditionEncounters, ...zhCampExtraEvents, ...zhNativeUi,
};
export type MessageId = keyof typeof chineseMessages;
export const localizedMessages: Record<'zh-Hans' | 'en', Record<MessageId, string>> = {
  'zh-Hans': chineseMessages,
  en: {
    ...enEvents, ...enEngine, ...enNativeMenu,
    ...enUi, ...enSwamp, ...enActions, ...enShell, ...enDialogs,
    ...enHints, ...enMap, ...enStory, ...enFlight, ...enCampEvents,
    ...enResident, ...enFieldLog, ...enNativeLog, ...enCampScene, ...enResidentDialog, ...enLinCen,
    ...enExpeditionDistricts, ...enExpeditionSites, ...enExpeditionEncounters, ...enCampExtraEvents, ...enNativeUi,
  },
};

export function message(locale: Locale, id: MessageId, ...values: Array<string | number>): string {
  const builtin = localizedMessages[locale === 'en' ? 'en' : 'zh-Hans'][id];
  const template = formatTermReferences(publishedText(locale, id, builtin), locale);
  return template.replace(/\{(\d+)\}/g, (token, index: string) => values[Number(index)]?.toString() ?? token);
}

// Some historical save fields store the original Chinese wording as data.
export function bundledChineseTemplate(id: MessageId): string {
  return chineseMessages[id];
}

export function itemHelpDescription(locale: Locale, id: string): string | undefined {
  const catalog: typeof zhItemHelp = locale === 'en' ? enItemHelp : zhItemHelp;
  if (!Object.hasOwn(catalog, id)) return undefined;
  return formatTermReferences(publishedText(locale, 'help:' + id, catalog[id as keyof typeof catalog]), locale);
}

export function renderItemHelpDescriptions(locale: Locale): Record<string, string> {
  return Object.fromEntries(Object.keys(zhItemHelp).map(id => [id, itemHelpDescription(locale, id)!]));
}
