import { message, type MessageId } from '@district17/survival-engine';
import type { ButtonHelpContext } from './types';

const clean = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();
const numeric = (value: unknown): number | undefined => {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(number) ? number : undefined;
};
const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const READABLE_RESOURCES = ['wood', 'fur', 'meat', 'cured meat', 'bait', 'scales', 'teeth', 'leather', 'cloth', 'iron', 'coal', 'sulphur', 'steel', 'bullets', 'energy cell', 'alien alloy', 'torch', 'medicine', 'hypo', 'stim', 'charm', 'water', 'hp'];

/** Reasons describe the existing disabled state. No availability predicates, cost
 * getters, handlers or simulation helpers run while a player reads a hint. */
export function eventDisabledReasons(target: HTMLElement, context: ButtonHelpContext): string[] {
  const button = target.closest<HTMLElement>('button, .button, [role="button"]');
  const panel = button?.closest<HTMLElement>('.eventPanel');
  if (!button || !panel) return [];
  const locale = context.ui?.locale ?? 'zh-Hans';
  const t = (id: MessageId, ...values: Array<string | number>) => message(locale, id, ...values);
  const native = context.native;
  const data = (element: HTMLElement, key: string): unknown => context.jquery?.(element).data(key);
  const factor = native?.Engine.options.doubleTime ? 2 : 1;
  const savedRemaining = numeric(native?.State.cooldown?.[button.id]);
  const cooling = data(button, 'onCooldown') === true || button.dataset.cooling === 'true' || (savedRemaining ?? 0) > 0;
  const disabled = cooling || button.hasAttribute('disabled') || button.getAttribute('aria-disabled') === 'true' ||
    button.classList.contains('disabled') || data(button, 'disabled') === true;
  if (!disabled) return [];
  const annotated = clean(button.getAttribute('data-disabled-reason'));
  if (annotated) return [annotated];
  const cooldownReason = () => {
    if (!cooling) return [];
    const deadline = numeric(data(button, 'cooldownUntil'));
    const seconds = (savedRemaining ?? 0) > 0 ? savedRemaining! / factor : deadline !== undefined ? Math.max(0, deadline - Date.now()) / 1000 : undefined;
    return [seconds !== undefined && seconds > 0
      ? t('hint.detail.cooldown', (Math.ceil(seconds * 10) / 10).toFixed(1))
      : t('hint.eventReason.cooldown')];
  };
  if (!native) return cooldownReason().length ? cooldownReason() : [t('hint.eventReason.conditions')];

  const id = button.id, world = record(native.World), path = record(native.Path);
  const stores = native.State.stores ?? {}, outfit = native.Path.outfit ?? {};
  const perks = record(native.State.character?.perks) ?? {};
  const translate = (key: string) => key === 'hp' ? t('hint.eventReason.health') : key === 'water' ? t('hint.eventReason.water') : native.translate(key);
  const active = native.Events.activeEvent();
  const scene = native.Events.activeScene ? active?.scenes[native.Events.activeScene] : undefined;
  const choice = scene?.buttons?.[id];

  // Already-owned or exhausted choices remain impossible even with enough
  // materials. Their real restriction takes precedence over an irrelevant bill.
  let availability: string | undefined;
  if (id === 'buyCompass' && (numeric(stores.compass) ?? 0) >= 1) availability = t('hint.eventReason.compass', native.translate('compass'));
  else if (id === 'buyMap' && world?.seenAll === true) availability = t('hint.eventReason.map');
  else {
    const learned: Record<string, string> = { evasion: 'evasive', precision: 'precise', force: 'barbarian' };
    const perk = learned[id] ?? (id === 'learn' && active?.title === native.translate('The Scout') ? 'scout' : undefined);
    if (perk && perks[perk]) availability = t('hint.eventReason.learned', native.translate(perk));
    else if (['engineering', 'medical', 'martial'].includes(id) && native.World.state?.[id]) availability = t('hint.eventReason.explored', native.translate(id));
    else if (id === 'command') {
      const missing = ['engineering', 'medical', 'martial'].filter(key => !native.World.state?.[key]);
      if (missing.length) availability = t('hint.eventReason.explore', missing.map(translate).join(t('hint.list.comma')));
    }
  }
  if (availability) return [availability, ...cooldownReason()];

  const reasons: string[] = [];
  const healing: Record<string, string> = { eat: 'cured meat', meds: 'medicine', hypo: 'hypo' };
  const healingResource = healing[id];
  const health = numeric(native.World.health);
  const fighter = panel.querySelector<HTMLElement>('#wanderer');
  const armour = (numeric(stores['kinetic armour']) ?? 0) > 0 ? 75 : (numeric(stores['s armour']) ?? 0) > 0 ? 35
    : (numeric(stores['i armour']) ?? 0) > 0 ? 15 : (numeric(stores['l armour']) ?? 0) > 0 ? 5 : 0;
  const maximumHealth = (fighter ? numeric(data(fighter, 'maxHp')) : undefined) ?? (numeric(world?.BASE_HEALTH) ?? 10) + armour;
  if ((healingResource || id === 'use-stim') && health !== undefined && health >= maximumHealth) reasons.push(t('hint.eventReason.fullHealth'));
  if (id === 'shld' && (numeric(stores['kinetic armour']) ?? 0) < 1) reasons.push(t('hint.eventReason.shield', native.translate('kinetic armour')));

  const costs = new Map<string, { label: string; required: number }>();
  const addCost = (key: string, required: unknown, label = translate(key)) => {
    const amount = numeric(required);
    if (amount !== undefined && amount > 0 && !(key === 'torch' && (numeric(outfit.glowstone) ?? 0) > 0)) costs.set(key, { label, required: amount });
  };
  for (const [key, required] of Object.entries(choice?.cost ?? {})) addCost(key, required);
  const weapon = id.startsWith('attack_') ? record(record(world?.Weapons)?.[id.slice(7).replace(/-/g, ' ')]) : undefined;
  for (const [key, required] of Object.entries(record(weapon?.cost) ?? {})) addCost(key, required);
  if (healingResource) addCost(healingResource, 1);
  const knownKeys = [...new Set([...READABLE_RESOURCES, ...Object.keys(stores), ...Object.keys(outfit), ...costs.keys()])];
  const labels = [...button.querySelectorAll('.tooltip .row_key')], values = [...button.querySelectorAll('.tooltip .row_val')];
  labels.forEach((element, index) => {
    const label = clean(element.textContent);
    const key = element.getAttribute('data-resource-key') ?? knownKeys.find(candidate => candidate === label || native.translate(candidate) === label);
    if (key) addCost(key, values[index]?.textContent, label);
  });
  const inventory = native.Engine.activeModule === native.World || !!healingResource ? outfit : stores;
  for (const [key, cost] of costs) {
    const available = key === 'water' ? numeric(native.World.water) ?? 0 : key === 'hp' ? health ?? 0 : numeric(inventory[key]) ?? 0;
    const missing = Math.max(0, Math.round((cost.required - available) * 1000) / 1000);
    if (missing > 0) reasons.push(t('ui.event.shortage', cost.label, missing, cost.required, available));
  }

  const row = button.closest<HTMLElement>('.lootRow');
  const lootButton = row?.querySelector<HTMLElement>('.lootTake');
  const remainingLoot = lootButton ? numeric(data(lootButton, 'numLeft')) : numeric(data(button, 'numLeft'));
  const resource = row ? String(data(row, 'item') ?? '') : '';
  const weightOf = (key: string) => numeric(record(path?.Weight)?.[key]) ?? 1;
  const bagBonus = (numeric(stores['cargo drone']) ?? 0) > 0 ? 100 : (numeric(stores.convoy) ?? 0) > 0 ? 60 : (numeric(stores.wagon) ?? 0) > 0 ? 30 : (numeric(stores.rucksack) ?? 0) > 0 ? 10 : 0;
  const capacity = (numeric(path?.DEFAULT_BAG_SPACE) ?? 10) + bagBonus;
  const used = Object.entries(outfit).reduce((sum, [key, amount]) => sum + (numeric(amount) ?? 0) * weightOf(key), 0);
  const free = capacity - used;
  if (row && (remainingLoot ?? 0) <= 0) reasons.push(t('hint.eventReason.pickedUp'));
  else if (row && resource && free < weightOf(resource)) reasons.push(t('hint.eventReason.noSpaceFor', translate(resource)));
  if (id === 'loot_takeEverything') {
    const loot = [...panel.querySelectorAll<HTMLElement>('.lootRow')].flatMap(item => {
      const take = item.querySelector<HTMLElement>('.lootTake');
      return take && (numeric(data(take, 'numLeft')) ?? 0) > 0 ? [String(data(item, 'item') ?? '')] : [];
    });
    if (!loot.length) reasons.push(t('hint.eventReason.noLoot'));
    else if (loot.every(key => free < weightOf(key))) reasons.push(t('hint.eventReason.noSpace'));
  }
  reasons.push(...cooldownReason());
  return reasons.length ? [...new Set(reasons)] : [t('hint.eventReason.conditions')];
}
