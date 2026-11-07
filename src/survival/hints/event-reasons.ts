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
      ? `冷却中：约${(Math.ceil(seconds * 10) / 10).toFixed(1)}秒后可再次使用。`
      : '冷却中，请等待进度条结束。'];
  };
  if (!native) return cooldownReason().length ? cooldownReason() : ['当前事件条件未满足。'];

  const id = button.id, world = record(native.World), path = record(native.Path);
  const stores = native.State.stores ?? {}, outfit = native.Path.outfit ?? {};
  const perks = record(native.State.character?.perks) ?? {};
  const translate = (key: string) => key === 'hp' ? '生命' : key === 'water' ? '饮水' : native.translate(key);
  const active = native.Events.activeEvent();
  const scene = native.Events.activeScene ? active?.scenes[native.Events.activeScene] : undefined;
  const choice = scene?.buttons?.[id];

  // Already-owned or exhausted choices remain impossible even with enough
  // materials. Their real restriction takes precedence over an irrelevant bill.
  let availability: string | undefined;
  if (id === 'buyCompass' && (numeric(stores.compass) ?? 0) >= 1) availability = '已拥有1个手持导航仪，无需重复购买。';
  else if (id === 'buyMap' && world?.seenAll === true) availability = '地图已全部揭示，无需重复购买地图。';
  else {
    const learned: Record<string, string> = { evasion: 'evasive', precision: 'precise', force: 'barbarian' };
    const perk = learned[id] ?? (id === 'learn' && active?.title === native.translate('The Scout') ? 'scout' : undefined);
    if (perk && perks[perk]) availability = `已掌握${native.translate(perk)}，无需重复学习。`;
    else if (['engineering', 'medical', 'martial'].includes(id) && native.World.state?.[id]) availability = `已完成${native.translate(id)}探索。`;
    else if (id === 'command') {
      const missing = ['engineering', 'medical', 'martial'].filter(key => !native.World.state?.[key]);
      if (missing.length) availability = `尚需完成${missing.map(translate).join('、')}探索。`;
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
  if ((healingResource || id === 'use-stim') && health !== undefined && health >= maximumHealth) reasons.push('当前生命已满。');
  if (id === 'shld' && (numeric(stores['kinetic armour']) ?? 0) < 1) reasons.push('尚未装备动能装甲，无法使用护盾。');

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
    const label = clean(element.textContent), key = knownKeys.find(candidate => candidate === label || native.translate(candidate) === label);
    if (key) addCost(key, values[index]?.textContent, label);
  });
  const inventory = native.Engine.activeModule === native.World || !!healingResource ? outfit : stores;
  for (const [key, cost] of costs) {
    const available = key === 'water' ? numeric(native.World.water) ?? 0 : key === 'hp' ? health ?? 0 : numeric(inventory[key]) ?? 0;
    const missing = Math.max(0, Math.round((cost.required - available) * 1000) / 1000);
    if (missing > 0) reasons.push(`物资不足：${cost.label}还缺${missing}（需要${cost.required}，现有${available}）。`);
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
  if (row && (remainingLoot ?? 0) <= 0) reasons.push('该物品已拾取完。');
  else if (row && resource && free < weightOf(resource)) reasons.push(`背包空间不足，无法装入${translate(resource)}。`);
  if (id === 'loot_takeEverything') {
    const loot = [...panel.querySelectorAll<HTMLElement>('.lootRow')].flatMap(item => {
      const take = item.querySelector<HTMLElement>('.lootTake');
      return take && (numeric(data(take, 'numLeft')) ?? 0) > 0 ? [String(data(item, 'item') ?? '')] : [];
    });
    if (!loot.length) reasons.push('没有可拾取的物资。');
    else if (loot.every(key => free < weightOf(key))) reasons.push('背包空间不足，无法再拾取物资。');
  }
  reasons.push(...cooldownReason());
  return reasons.length ? [...new Set(reasons)] : ['当前事件条件未满足。'];
}
