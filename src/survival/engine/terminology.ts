import english from './i18n/locales/en/terms.js';
import { publishedText } from './i18n/publication.js';
import simplifiedChinese from './i18n/locales/zh-Hans/terms.js';
import { normalizeLocale, type Locale, type LocaleInput } from './i18n/locale.js';

export type { Locale } from './i18n/locale.js';
export type TermId = keyof typeof simplifiedChinese;

const hasTerm = (id: string): id is TermId => Object.hasOwn(simplifiedChinese, id);

export function term(id: TermId, locale: LocaleInput = 'zh-Hans'): string {
  const language = normalizeLocale(locale);
  return publishedText(language, 'term:' + id, (language === 'en' ? english : simplifiedChinese)[id]);
}

export function formatTermReferences(text: string, locale: LocaleInput = 'zh-Hans'): string {
  return text.replace(/\{term:([^{}]+)\}/g, (token, id: string) => hasTerm(id) ? term(id, locale) : token);
}

const landmarkTerms = {
  A: 'place.camp', I: 'place.metalWarehouse', C: 'place.thermalStation', S: 'place.chemicalDepot',
  H: 'place.apartment', V: 'place.utilityTunnel', O: 'place.abandonedDistrict', Y: 'place.innerCity',
  P: 'place.outpost', W: 'place.crashedShuttle', B: 'place.abandonedShaft', F: 'place.battlefield',
  M: 'place.wastewater', U: 'place.destroyedSettlement', X: 'place.patrolMothership', R: 'place.southRidgeResearch',
} satisfies Record<string, TermId>;

export function landmarkName(tile: string, locale: LocaleInput = 'zh-Hans'): string | undefined {
  return Object.hasOwn(landmarkTerms, tile) ? term(landmarkTerms[tile as keyof typeof landmarkTerms], locale) : undefined;
}

const legacyAliases: Readonly<Record<string, TermId>> = {
  builder: 'person.campRepairer',
  thieves: 'person.thief',
  hp: 'stat.hp',
  'glow stone': 'item.glowstone',
  Fabricator: 'building.fabricator',
  'A Whirring Fabricator': 'building.fabricator',
  Ship: 'vehicle.petrel',
  'The Nomad': 'person.nomad',
  'The Village': 'place.camp',
  'iron mine': 'place.metalWarehouse',
  'coal mine': 'place.thermalStation',
  'sulphur mine': 'place.chemicalDepot',
  'Iron Mine': 'place.metalWarehouse',
  'The Iron Mine': 'place.metalWarehouse',
  'Coal Mine': 'place.thermalStation',
  'The Coal Mine': 'place.thermalStation',
  'Sulphur Mine': 'place.chemicalDepot',
  'The Sulphur Mine': 'place.chemicalDepot',
  'An Old House': 'place.apartment',
  'A Damp Cave': 'place.utilityTunnel',
  'An Abandoned Town': 'place.abandonedDistrict',
  'A Deserted Town': 'place.abandonedDistrict',
  'A Ruined City': 'place.innerCity',
  'An Outpost': 'place.outpost',
  'A Crashed Starship': 'place.crashedShuttle',
  'A Crashed Ship': 'place.crashedShuttle',
  'A Borehole': 'place.abandonedShaft',
  'A Huge Borehole': 'place.abandonedShaft',
  'A Battlefield': 'place.battlefield',
  'A Forgotten Battlefield': 'place.battlefield',
  'A Murky Swamp': 'place.wastewater',
  'A Destroyed Village': 'place.destroyedSettlement',
  'A Ravaged Battleship': 'place.patrolMothership',
  'Engineering Wing': 'place.mothershipEngineering',
  'engineering': 'place.mothershipEngineering',
  'Martial Wing': 'place.mothershipSecurity',
  'martial': 'place.mothershipSecurity',
  'Medical Wing': 'place.mothershipMedical',
  'medical': 'place.mothershipMedical',
  'Command Deck': 'place.mothershipCommand',
  'command deck': 'place.mothershipCommand',
};

const blueprintItems: Readonly<Record<string, TermId>> = {
  'hypo blueprint': 'item.hypo',
  'kinetic armour blueprint': 'item.kinetic armour',
  'disruptor blueprint': 'item.disruptor',
  'plasma rifle blueprint': 'item.plasma rifle',
  'stim blueprint': 'item.stim',
  'glowstone blueprint': 'item.glowstone',
};

export function legacyTerm(source: string, locale: Locale): string | undefined {
  if (Object.hasOwn(blueprintItems, source)) {
    const name = term(blueprintItems[source], locale);
    return term('format.blueprint', locale).replace('{0}', name);
  }
  const normalized = source.replaceAll('&nbsp;', ' ');
  if (Object.hasOwn(legacyAliases, normalized)) return term(legacyAliases[normalized], locale);
  for (const category of ['item', 'building', 'job', 'perk']) {
    const id = category + '.' + source;
    if (hasTerm(id)) return term(id, locale);
  }
}
