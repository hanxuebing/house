import { eventDisabledReasons } from './event-reasons';
import { message, productionCycleSeconds, itemHelpDescription, term, type Locale, type MessageId, type NativeRuntime } from '@district17/survival-engine';
import { usesStarterFuel } from '../native-controls';
import { explorationUnlock } from '../opening-guidance';
import { ROUTE_COST } from '../domain/interactions';
import type { ButtonHelp, ButtonHelpContext, ButtonHelpDetailKind, ButtonHelpResolver } from './types';
import { NATIVE_ROW_HINT_SELECTOR } from './types';
import { itemHelpDescriptions } from './item-help';

const clean = (value: string | null | undefined): string => (value ?? '').replace(/\s+/g, ' ').trim();
const numeric = (value: unknown): number | undefined => {
  const result = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(result) ? result : undefined;
};
const record = (value: unknown): Record<string, unknown> | undefined => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const numberField = (value: unknown, key: string): number | undefined => numeric(record(value)?.[key]);
const hintLocale = (context: ButtonHelpContext): Locale => context.ui?.locale ?? 'zh-Hans';
const hintText = (context: ButtonHelpContext) => (id: MessageId, ...values: Array<string | number>) => message(hintLocale(context), id, ...values);
const isStoking = (context: ButtonHelpContext) => context.ui?.actions.fire.fireMode === 'stoke' || Number(context.native?.State.game?.fire?.value) > 0;
const RESOURCE_KEYS = ['wood', 'fur', 'meat', 'cured meat', 'bait', 'scales', 'teeth', 'leather', 'cloth', 'iron', 'coal', 'sulphur', 'steel', 'bullets', 'energy cell', 'alien alloy', 'torch', 'medicine', 'hypo', 'stim', 'charm', 'water', 'hp', ...Object.keys(itemHelpDescriptions)];

/** Read a detached clone: native tooltip costs and cooldowns must not become the title. */
function labelOf(target: HTMLElement): string {
  const source = target.querySelector('.field-action-label') ?? target;
  const clone = source.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.tooltip, .cooldown, .purchase-feedback, .field-action-state, .field-progress, .workspace-state, .combat-attack-uses, .damageText, input, textarea, svg, [aria-hidden="true"]').forEach(node => node.remove());
  return clean(clone.textContent) || clean(target.getAttribute('aria-label'));
}

function meta(context: ButtonHelpContext, target: HTMLElement, key: string): unknown {
  // Getter only. Do not invoke a native handler, availability callback or boosted callback.
  return context.jquery?.(target).data(key) as unknown;
}

interface Cost { label: string; amount: number; key?: string }
function resourceKey(label: string, native: NativeRuntime): string | undefined {
  const candidates = new Set([...RESOURCE_KEYS, ...Object.keys(native.State.stores ?? {}), ...Object.keys(native.Path.outfit ?? {})]);
  return [...candidates].find(key => key === label || native.translate(key) === label);
}

function costsOf(target: HTMLElement, native?: NativeRuntime): Cost[] {
  const labels = [...target.querySelectorAll('.tooltip .row_key')];
  const values = [...target.querySelectorAll('.tooltip .row_val')];
  return labels.flatMap((node, index): Cost[] => {
    const label = clean(node.textContent), amount = numeric(values[index]?.textContent);
    const key = node.getAttribute('data-resource-key') ?? (native ? resourceKey(label, native) : undefined);
    return label && amount !== undefined && amount >= 0 ? [{ label, amount, key }] : [];
  });
}

function inventoryAmount(context: ButtonHelpContext, key: string): number | undefined {
  const native = context.native;
  if (!native) return undefined;
  if (key === 'water') return numeric(native.World.water);
  if (key === 'hp') return numeric(native.World.health);
  const inventory = native.Engine.activeModule === native.World ? native.Path.outfit : native.State.stores;
  return numeric(inventory?.[key]) ?? 0;
}

function resolvedNativeNode(target: HTMLElement, context: ButtonHelpContext): HTMLElement {
  const id = target.id === 'field-fire' ? isStoking(context) ? 'stokeButton' : 'lightButton'
    : target.id === 'field-gather' ? 'gatherButton' : target.id === 'field-traps' ? 'trapsButton' : '';
  return id ? target.ownerDocument.getElementById(id) ?? target : target;
}

function rowLabel(row: Element, fallback: string): string {
  const key = [...row.children].find(node => node.classList.contains('row_key'));
  return clean(key?.textContent) || fallback;
}

function nativeRowHelp(row: HTMLElement): ButtonHelp | null {
  const tooltip = row.querySelector(':scope > .tooltip');
  if (!tooltip) return null;
  const title = rowLabel(row, '');
  const labels = tooltip.querySelectorAll(':scope > .row_key');
  if (!labels.length) return { title, description: clean(tooltip.textContent) };

  const descriptions: string[] = [];
  const details: string[] = [];
  for (const label of labels) {
    const value = label.nextElementSibling;
    const text = clean(label.textContent);
    if (value?.matches('.row_val')) details.push(text + ' ' + clean(value.textContent));
    else if (text) descriptions.push(text);
  }
  return { title, description: descriptions.join(' '), details };
}

function workerHelp(row: HTMLElement, context: ButtonHelpContext): ButtonHelp | null {
  const native = context.native;
  const key = row.getAttribute('key') ?? '';
  if (!native || !Object.hasOwn(native.Outside._INCOME, key)) return null;
  const income = native.Outside._INCOME[key];
  const t = hintText(context);
  const details: string[] = [];
  const detailKinds: NonNullable<ButtonHelp['detailKinds']> = {};
  const delay = productionCycleSeconds(key, income.delay, native.State.game?.temperature?.value);
  if (delay > income.delay) {
    const line = t('hint.row.coldPeriod', income.delay, Number(delay.toFixed(2)));
    details.push(line);
    detailKinds[line] = 'warning';
  }
  for (const [resource, amount] of Object.entries(income.stores)) {
    const line = t('hint.row.resourceChange', native.translate(resource), amount > 0 ? '+' + amount : amount);
    details.push(line);
    if (amount !== 0) detailKinds[line] = amount < 0 ? 'consumption' : 'production';
  }
  return {
    title: native.translate(key),
    description: t('hint.row.perPerson', Number(delay.toFixed(2))),
    details,
    detailKinds,
  };
}

function outfitHelp(target: HTMLElement, context: ButtonHelpContext): ButtonHelp | null {
  const row = target.closest('.outfitRow');
  if (!row || !target.matches('.upBtn,.dnBtn,.upManyBtn,.dnManyBtn')) return null;
  const t = hintText(context);
  const key = row.getAttribute('key') ?? '';
  const name = rowLabel(row, context.native?.translate(key) || key || t('hint.row.item'));
  const increase = target.matches('.upBtn,.upManyBtn'), amount = target.matches('.upManyBtn,.dnManyBtn') ? 10 : 1;
  const details: string[] = [];
  const carried = numeric(context.native?.Path.outfit?.[key]) ?? 0;
  const stocked = numeric(context.native?.State.stores?.[key]);
  if (stocked !== undefined) details.push(t('hint.row.stock', carried, stocked));
  // Path.getFreeSpace repairs corrupt values in place; hover must never call it.
  return { title: t(increase ? 'hint.row.packTitle' : 'hint.row.unpackTitle', amount, name), description: increase
    ? t('hint.row.pack', amount, name)
    : t('hint.row.unpack', amount, name),
  details: [...details, t('hint.row.beforeDeparture')] };
}

const staticHelpIds: Record<string, readonly [MessageId, MessageId, ...MessageId[]]> = {
  "flight-skip": ["hint.flight.skip.title", "hint.flight.skip.description"],
  "outro-restart": ["hint.flight.embers.title", "hint.flight.embers.description"],
  "workspace-close": ["hint.workspace.close.title", "hint.workspace.close.description"],
  "workspace-task-fabricator": ["hint.workspace.fabricator.title", "hint.workspace.fabricator.description"],
  "workspace-task-ship": ["hint.workspace.ship.title", "hint.workspace.ship.description"],
  "restart-cancel": ["hint.restart.cancel.title", "hint.restart.cancel.description"],
  "restart-confirm": ["hint.restart.confirm.title", "hint.restart.confirm.description"],
  "field-open-workspace": ["hint.workspace.open.title", "hint.workspace.open.description"],
  "field-build": ["hint.workspace.build.title", "hint.workspace.build.description"],
  "field-workers": ["hint.workspace.jobs.title", "hint.workspace.jobs.description"],
  "workers-reset": ["hint.workspace.resetWorkers.title", "hint.workspace.resetWorkers.description"],
  "field-pack": ["hint.workspace.pack.title", "hint.workspace.pack.description"],
  "port-intel": ["hint.intel.title", "hint.intel.description"],
  "port-key": ["hint.key.title", "hint.key.description"],
  "key-apply": ["hint.key.apply.title", "hint.key.apply.description", "hint.key.usage"],
  "key-clear": ["hint.key.clear.title", "hint.key.clear.description"],
  "key-check": ["hint.key.check.title", "hint.key.check.description"],
  "resident-leave": ["hint.resident.leave.title", "hint.resident.leave.description"],
  "port-ascii": ["hint.display.ascii.title", "hint.display.ascii.description"],
  "port-motion": ["hint.display.motion.title", "hint.display.motion.description", "hint.display.reducedMotion"],
  "port-background": ["hint.display.background.title", "hint.display.background.description"],
};

function modernHelp(target: HTMLElement, context: ButtonHelpContext): ButtonHelp | null {
  const t = hintText(context);
  const id = target.id;
  if (Object.hasOwn(staticHelpIds, id)) {
    const [title, description, ...details] = staticHelpIds[id];
    return { title: t(title), description: t(description), details: details.map(key => t(key)) };
  }
  if (target.closest('.terrain-controls')) return { title: clean(target.getAttribute('aria-label')) || t('hint.terrain.move.title'), description: t('hint.terrain.move.description'), details: [t('hint.terrain.move.supplies')] };
  if (target.matches('.production-resource > summary')) return { title: t('hint.production.title'), description: t('hint.production.description'), details: [t('hint.production.estimate')] };
  const action = target.getAttribute('data-resident-action');
  if (action === 'offer') return { title: t('hint.resident.offer.title'), description: t('hint.resident.offer.description'), details: [t('hint.resident.offer.outcome'), t('hint.resident.offer.once')] };
  if (action === 'explain') return { title: t('hint.resident.explain.title'), description: t('hint.resident.explain.description'), details: [t('hint.resident.explain.once')] };
  if (action === 'scout') {
    const payment = target.getAttribute('data-resident-payment');
    const cost = payment === 'wood' ? t('hint.resident.woodCost', ROUTE_COST.wood) : t('hint.resident.foodCost', ROUTE_COST.food);
    const detail = payment ? t('hint.resident.payOnAccept', cost) : t('hint.resident.payAlternative', cost, ROUTE_COST.wood);
    return { title: t('hint.resident.scout.title'), description: t('hint.resident.scout.description'), details: [detail, t('hint.resident.scout.verify')] };
  }
  if (action === 'followup') return { title: t('hint.resident.followup.title'), description: t('hint.resident.followup.description'), details: [t('hint.resident.followup.time'), t('hint.resident.followup.once'), t('hint.resident.followup.limit')] };
  if (target.tagName.toLowerCase() === 'summary') return target.closest('#native-workspace')
    ? { title: t('hint.workspace.full.title'), description: context.ui?.workspaceOpen ? t('hint.workspace.full.collapse') : t('hint.workspace.full.expand') }
    : { title: labelOf(target) || t('hint.story.record.title'), description: t('hint.story.record.description') };
  if (target.closest('dialog') && target.closest('form[method="dialog"], [data-dialog-close]')) return { title: t('hint.dialog.return.title'), description: target.closest('#resident-dialog') ? t('hint.dialog.return.resident') : t('hint.dialog.return.terminal') };
  return null;
}

function eventHelp(target: HTMLElement, context: ButtonHelpContext, label: string): ButtonHelp | null {
  const t = hintText(context);
  if (!target.closest('#event,.eventPanel')) return null;
  const native = context.native, current = native?.Events.activeEvent();
  const eventTitle = current?.title || clean(target.closest('.eventPanel')?.querySelector('.eventTitle')?.textContent) || t('hint.event.current');
  const sceneName = native?.Events.activeScene;
  const choice = sceneName ? current?.scenes[sceneName]?.buttons?.[target.id] : undefined;
  const is = (source: string) => eventTitle === source || !!native && eventTitle === native.translate(source);
  if (is('The Master')) {
    const lesson = t('hint.master.lesson');
    if (sceneName === 'start' && target.id === 'agree') return {
      title: t('hint.master.host.title'), description: t('hint.master.host.description'),
      details: [t('hint.master.host.payment')],
    };
    if (target.id === 'deny') return { title: t('hint.master.deny.title'), description: t('hint.master.deny.description') };
    if (target.id === 'evasion') return {
      title: term('perk.evasive', hintLocale(context)), description: t('hint.master.evasion'), details: [lesson],
    };
    if (target.id === 'precision') return {
      title: term('perk.precise', hintLocale(context)), description: t('hint.master.precision'), details: [lesson],
    };
    if (target.id === 'force') return {
      title: term('perk.barbarian', hintLocale(context)), description: t('hint.master.force'),
      details: [t('hint.master.force.note'), lesson],
    };
    if (target.id === 'nothing') return {
      title: t('hint.master.skip.title'), description: t('hint.master.skip.description'),
    };
  }
  if (target.id === 'buyCompass') return { title: label || t('hint.compass.buy.title'), description: t('hint.compass.buy.description') };
  if (is('Export / Import')) {
    if (target.id === 'export') return { title: t('hint.save.export.title'), description: t('hint.save.export.description') };
    if (target.id === 'import' || target.id === 'yes') return { title: t('hint.save.import.title'), description: t('hint.save.import.description'), details: [t('hint.save.import.invalid')] };
    if (target.id === 'okay') return { title: t('hint.save.import.confirm.title'), description: t('hint.save.import.confirm.description'), details: [t('hint.save.import.confirm.backup')] };
    if (['cancel', 'no'].includes(target.id)) return { title: label || t('hint.save.import.cancel.title'), description: t('hint.save.import.cancel.description') };
  }
  if (is('Restart?')) return target.id === 'yes'
    ? { title: t('hint.restart.confirm.title'), description: t('hint.restart.event.confirm'), details: [t('hint.restart.exportFirst')] }
    : { title: t('hint.restart.continue.title'), description: t('hint.restart.continue.description') };
  if (is('Go Hyper?')) return target.id === 'yes'
    ? { title: t('hint.speed.on.title'), description: t('hint.speed.on.description') }
    : { title: t('hint.speed.off.title'), description: t('hint.speed.off.description') };
  if (is('Ready to Leave?')) return target.id === 'fly'
    ? { title: t('hint.flight.confirm.title'), description: t('hint.flight.confirm.description') }
    : { title: t('hint.flight.cancel.title'), description: t('hint.flight.cancel.description') };
  if (choice?.nextScene === 'end') return { title: label || t('hint.event.end.title'), description: t('hint.event.end.description', label || t('hint.event.leave'), eventTitle), details: [t('hint.event.end.loot')] };
  return { title: label || t('hint.event.choice.title'), description: t('hint.event.choice.description', eventTitle, label || target.id || t('hint.event.continue')), details: [t('hint.event.choice.cost')] };
}

function nativeHelp(target: HTMLElement, context: ButtonHelpContext, label: string): ButtonHelp | null {
  const t = hintText(context);
  const native = context.native, id = target.id;
  const temperatureHelp = t('hint.fire.temperature');
  const row = outfitHelp(target, context);
  if (row) return row;
  if (id === 'lightButton' || id === 'field-fire' && !isStoking(context)) return { title: t('ui.action.fire.lightNative'), description: t('hint.fire.light.description'), details: [t('hint.fire.light.fuel'), temperatureHelp, t('hint.fire.warmth')] };
  if (id === 'stokeButton' || id === 'field-fire') {
    const initialFuel = !!native && usesStarterFuel(native);
    return { title: t('ui.action.fire.stokeNative'), description: initialFuel
      ? t('hint.fire.stoke.spare')
      : t('hint.fire.stoke.stock'),
    details: Number(native?.State.game?.fire?.value) >= 4
      ? [initialFuel ? t('hint.fire.stoke.capSpare') : t('hint.fire.stoke.capStock'), temperatureHelp]
      : [temperatureHelp] };
  }
  if (id === 'gatherButton' || id === 'field-gather') return { title: t('hint.gather.title'), description: t('hint.gather.description'), details: [t('hint.gather.cart')] };
  if (id === 'trapsButton' || id === 'field-traps') return { title: t('hint.traps.title'), description: t('hint.traps.description') };
  if (id === 'embarkButton') {
    return { title: t('hint.embark.title'), description: t('hint.embark.description'), details: [t('hint.embark.rations'), t('hint.embark.cooldown')] };
  }
  if (id === 'reinforceButton') return { title: t('hint.flight.hull.title'), description: t('hint.flight.hull.description') };
  if (id === 'engineButton') return { title: t('hint.flight.engine.title'), description: t('hint.flight.engine.description') };
  if (id === 'liftoffButton') return { title: t('hint.flight.takeoff.title'), description: t('hint.flight.takeoff.description') };
  if (id === 'wait-btn') return { title: t('hint.flight.wait.title'), description: t('hint.flight.wait.description') };
  if (id.startsWith('attack_')) return { title: label || t('hint.combat.attack.title'), description: t('hint.combat.attack.description') };
  if (['eat', 'meds', 'hypo'].includes(id)) return { title: label || t('hint.combat.heal.title'), description: t('hint.combat.heal.description', term(id === 'eat' ? 'item.cured meat' : id === 'meds' ? 'item.medicine' : 'item.hypo', hintLocale(context))) };
  if (id === 'shld') return { title: t('hint.combat.shield.title'), description: t('hint.combat.shield.description') };
  if (id === 'use-stim') return { title: t('hint.combat.stim.title'), description: t('hint.combat.stim.description') };
  if (id === 'loot_takeEverything' || target.matches('.take-all-button')) {
    const next = meta(context, target, 'canLeave') === true
      ? (meta(context, target, 'leaveBtn') as JQuery<HTMLElement> | undefined)?.[0]
      : undefined;
    const followUp = next ? labelOf(next) : '';
    return { title: label || t('hint.loot.takeAll.title'), description: followUp
      ? t('hint.loot.takeAll.withAction', followUp) : t('hint.loot.takeAll.description') };
  }
  if (target.matches('.lootTake[data-needs-space]')) return { title: label || t('ui.native.loot.makeRoom'), description: t('hint.loot.makeRoom.description') };
  if (id.startsWith('all_take_')) return { title: label || t('hint.loot.takeStack.title'), description: t('hint.loot.takeStack.description') };
  if (id.startsWith('take_')) return { title: label || t('hint.loot.take.title'), description: t('hint.loot.take.description') };
  if (id.startsWith('location_') || target.classList.contains('headerButton')) return { title: label || t('hint.location.title'), description: t('hint.location.description', label || t('hint.location.current')) };
  if (id.startsWith('fabricate_') || target.hasAttribute('fabricateThing')) {
    const item = target.getAttribute('fabricateThing') || id.slice(10).replace(/-/g, ' ');
    return { title: label || native?.translate(item) || item, description: itemHelpDescription(hintLocale(context), item) || t('hint.recipe.fabricate', label || item) };
  }
  if (id.startsWith('build_') || target.hasAttribute('buildThing')) {
    const item = target.getAttribute('buildThing') || id.slice(6).replace(/-/g, ' ');
    if (target.closest('#buyBtns')) return { title: label || native?.translate(item) || item, description: itemHelpDescription(hintLocale(context), item) || t('hint.recipe.trade', label || native?.translate(item) || item) };
    return { title: label || native?.translate(item) || item, description: itemHelpDescription(hintLocale(context), item) || (target.closest('#craftBtns') ? t('hint.recipe.craft', label || item) : t('hint.recipe.build', label || item)) };
  }
  if (target.classList.contains('endGameOption') && target.dataset.endingAction === 'restart') {
    return { title: label || t('hint.restart.title'), description: t('hint.restart.description') };
  }
  return eventHelp(target, context, label);
}

function recipeLimit(target: HTMLElement, context: ButtonHelpContext) {
  const native = context.native;
  if (!native) return undefined;
  const item = target.getAttribute('buildThing') || target.getAttribute('fabricateThing');
  if (!item) return undefined;
  const owner = target.hasAttribute('fabricateThing') ? native.Fabricator : native.Room;
  const catalog = record(record(owner)?.[target.closest('#buyBtns') ? 'TradeGoods' : 'Craftables']);
  const recipe = record(catalog?.[item]);
  const maximum = numeric(recipe?.maximum);
  if (maximum === undefined) return undefined;
  const building = recipe?.type === 'building';
  const current = numeric(building ? native.State.game?.buildings?.[item] : native.State.stores?.[item]) ?? 0;
  return { building, current, maximum };
}

/** Only explicit UI navigation and read-only display controls are known to be free. */
function hasNoMaterialCost(target: HTMLElement): boolean {
  return ['field-build', 'field-workers', 'field-pack', 'workspace-task-fabricator', 'workspace-task-ship',
    'workspace-close', 'terminal-system-toggle', 'flight-skip', 'outro-restart', 'port-intel', 'port-key', 'key-apply', 'key-clear',
    'key-check', 'resident-leave', 'port-ascii', 'port-motion', 'port-background', 'restart-cancel', 'gatherButton',
    'field-gather', 'no_drop'].includes(target.id)
    || target.matches('summary, .headerButton, .outfitRow .upBtn, .outfitRow .dnBtn, .outfitRow .upManyBtn, .outfitRow .dnManyBtn')
    || target.getAttribute('data-resident-action') === 'explain';
}

/** The resolver only observes DOM/state. It never normalizes saves or prepares an interaction. */
export function createButtonHelpResolver(readContext: () => ButtonHelpContext): ButtonHelpResolver {
  return (target, originalTitle): ButtonHelp | null => {
    if (target.matches('.terrain-legend-toggle')) return null;
    if (target.closest('#terminal-system, #terminal-system-toggle, .menuBtn, .chapter-record, .resident-proposal-options > summary, #sound-dialog, #lin-cen-dialog .lin-cen-choices button, .lootMakeRoom')) return null;
    if (target.matches(NATIVE_ROW_HINT_SELECTOR)) return nativeRowHelp(target);
    const context = readContext(), t = hintText(context);
    const workerRow = target.closest<HTMLElement>('.workerRow');
    if (workerRow) return target === workerRow ? workerHelp(workerRow, context) : null;
    const scale = target.closest<HTMLElement>('[data-map-zoom]')?.dataset.mapZoom;
    if (scale) {
      return { title: scale === '1' ? t('hint.terrain.overview') : t('hint.terrain.zoom', scale), description: '' };
    }
    const label = labelOf(target), real = resolvedNativeNode(target, context);
    const eventReasons = target.closest('.eventPanel') ? eventDisabledReasons(target, context) : undefined;
    if (target.hasAttribute('data-inventory-hint')) {
      const key = target.dataset.inventoryHint || '';
      const locale = context.ui?.locale ?? 'zh-Hans';
      const title = target.dataset.inventoryLabel || key;
      const description = target.dataset.inventoryDescription || itemHelpDescription(locale, key) || message(locale, 'ui.inventory.hintDescription');
      const quantity = target.dataset.inventoryQuantity;
      if (quantity === undefined) return { title, description };
      const maximum = target.dataset.inventoryMaximum;
      const quantityDetail = target.hasAttribute('data-building')
        ? maximum ? t('ui.inventory.hintBuiltWithLimit', quantity, maximum) : t('ui.inventory.hintBuilt', quantity)
        : t('ui.inventory.hintStock', quantity);
      return { title, description, details: [quantityDetail] };
    }
    if ((target.id === 'buyCompass' || real.getAttribute('buildThing') === 'compass') && Number(context.native?.State.stores?.compass) >= 1) {
      return { title: eventReasons?.length ? term('item.compass', hintLocale(context)) : t('hint.compass.owned.title'), description: eventReasons?.length ? t('hint.compass.owned.description') : t('hint.compass.owned.limit'), details: [t('hint.compass.owned.pack', t('ui.workspace.pathLauncher'))], ...(eventReasons ? { unavailableReasons: eventReasons } : {}) };
    }
    let help = modernHelp(target, context) ?? nativeHelp(target, context, label);
    if (!help) {
      if (!label && !target.id) return null;
      const section = clean(target.closest('[data-legend]')?.getAttribute('data-legend'));
      help = { title: label || target.id, description: section ? t('hint.generic.section', section, label || target.id) : t('hint.generic.action', label || target.id) };
    }
    if (target.id === 'eat' && eventReasons) return { ...help, unavailableReasons: eventReasons };
    const details = [...(help.details ?? [])];
    const detailKinds = new Map<string, ButtonHelpDetailKind>();
    const addDetail = (text: string, kind: ButtonHelpDetailKind) => {
      details.push(text);
      detailKinds.set(clean(text), kind);
    };
    const warn = (id: MessageId, ...values: Array<string | number>) => addDetail(t(id, ...values), 'warning');
    const preservedTitle = target.id === 'field-pack' ? '' : clean(originalTitle ?? target.getAttribute('title'));
    const isFire = ['lightButton', 'stokeButton', 'field-fire'].includes(target.id);
    const initialFire = isFire && !!context.native && usesStarterFuel(context.native);
    const costs = initialFire ? [] : costsOf(real, context.native);
    const costRows = costs.map(cost => {
      const available = cost.key ? inventoryAmount(context, cost.key) : undefined;
      return { key: cost.key, label: cost.label, required: cost.amount, ...(available === undefined ? {} : {
        available, missing: Math.max(0, cost.amount - available),
      }) };
    });
    const costCaption = costs.map(cost => `${cost.label} ${cost.amount}`).join(t('hint.list.separator'));
    const comparableCost = (value: string) => value.replace(/[\s/；;、，,:：]+/g, '').replace(/[。.]$/, '');
    const duplicatesCost = costCaption && [costCaption, t('hint.detail.costs', costCaption)].some(copy => comparableCost(copy) === comparableCost(preservedTitle));
    if (preservedTitle && preservedTitle !== help.title && !duplicatesCost) details.push(t('hint.detail.previous', preservedTitle));
    if (costs.length) addDetail(t('hint.detail.costs', costCaption), 'cost');
    const shortage = costRows.flatMap(cost => {
      return cost.missing !== undefined && cost.missing > 0 ? [t('hint.detail.shortageItem', cost.label, cost.required, cost.available ?? '—', cost.missing)] : [];
    });
    if (shortage.length) addDetail(t('hint.detail.shortages', shortage.join(t('hint.list.separator'))), 'cost');
    if (!costs.length && (initialFire || hasNoMaterialCost(target))) details.push(initialFire ? t('hint.detail.spareFuel') : t('hint.detail.free'));
    const rawRemaining = numeric(context.native?.State.cooldown?.[real.id]);
    const remaining = rawRemaining === undefined ? undefined : rawRemaining / (context.native?.Engine.options.doubleTime ? 2 : 1);
    const cooling = (remaining ?? 0) > 0 || meta(context, real, 'onCooldown') === true || target.dataset.cooling === 'true';
    if (cooling) addDetail(remaining !== undefined && remaining > 0 ? t('hint.detail.cooldown', (Math.ceil(remaining * 10) / 10).toFixed(1)) : t('hint.detail.cooldownBar'), 'reason');
    const disabled = target.hasAttribute('disabled') || target.getAttribute('aria-disabled') === 'true' || real.classList.contains('disabled') || meta(context, real, 'disabled') === true;
    const limit = recipeLimit(real, context);
    const reachedLimit = limit && limit.current >= limit.maximum;
    if (limit?.building && !reachedLimit) details.push(t('ui.inventory.hintBuiltWithLimit', limit.current, limit.maximum));
    const reasonsBefore = details.length;
    const quick = target.id.startsWith('field-') ? target.id.slice(6) : '';
    if (['fire', 'gather', 'traps', 'pack'].includes(quick)) {
      const action = quick === 'fire' || quick === 'gather' || quick === 'traps' || quick === 'pack' ? context.ui?.actions[quick] : undefined;
      if (action?.disabled && action.state && action.statusId !== 'cooling' && action.statusId !== 'shortage' && action.statusId !== 'busy') warn('hint.detail.current', action.state);
    }
    if (disabled) {
      if (reachedLimit) warn('hint.recipe.limit', limit.current, limit.maximum);
      if (target.id === 'embarkButton' && (numeric(context.native?.Path.outfit?.['cured meat']) ?? 0) <= 0) warn('hint.blocked.rations');
      if (target.id === 'liftoffButton' && context.native && (numeric(context.native.State.game?.spaceShip?.hull) ?? 0) <= 0) warn('hint.blocked.hull');
      if (target.hasAttribute('data-resident-action') && context.ui?.resident.busy) warn('hint.blocked.resident');
      if (target.id === 'workspace-close' && context.ui?.workspaceRequired) warn('hint.blocked.workspace');
      if (target.id === 'workspace-task-fabricator' && !context.native?.Fabricator.tab) warn('hint.blocked.fabricator');
      if (target.id === 'workspace-task-ship' && !context.native?.Ship.tab) warn('hint.blocked.ship');
      if (['field-fire', 'field-gather', 'field-traps', 'field-pack', 'field-build', 'field-workers'].includes(target.id)) {
        if (context.native?.Events.activeEvent()) warn('hint.blocked.event');
        else if (context.native && (context.native.Engine.activeModule === context.native.World || context.native.Engine.activeModule === context.native.Space)) warn('hint.blocked.away');
        else if (target.id === 'field-build' && !target.ownerDocument.querySelector('#buildBtns .button,#craftBtns .button,#buyBtns .button')) warn('hint.blocked.construction');
        else if (target.id === 'field-workers' && !context.native?.Outside.tab) warn('hint.blocked.jobs');
        else if (target.id === 'field-pack' && !context.native?.Path.tab) warn('hint.blocked.departure', explorationUnlock(hintLocale(context)).detail);
      }
      if (!cooling && !shortage.length && details.length === reasonsBefore) warn('hint.blocked.generic');
    }
    const temperature = numeric(context.native?.State.game?.temperature?.value);
    if (temperature !== undefined && temperature <= 1 && real.matches('[buildThing]') && !real.closest('#buyBtns')) warn('hint.blocked.temperature');
    return { ...help, ...(eventReasons ? { unavailableReasons: eventReasons } : {}), ...(costRows.length ? { costs: costRows } : {}),
      ...(detailKinds.size ? { detailKinds: Object.fromEntries(detailKinds) } : {}),
      details: [...new Set(details.map(clean).filter(Boolean))] };
  };
}
