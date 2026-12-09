import type { EventDefinition, EventScene, NativeRuntime } from '@district17/survival-engine';
import { createEventOutcome, type EventOutcome } from './event-outcome';

type Method = (...args: any[]) => any;
type Events = NativeRuntime['Events'] & Record<string, any>;
interface FighterSave { hp: number; status: string; stunned: boolean; statusLeft?: number; stunLeft?: number; digital?: true }
interface PendingAttack { source: string; target: string; damage: number | 'stun'; type: 'melee' | 'ranged'; phase: 'pending' | 'landed'; left: number }
interface EventSave {
  version: 1;
  path: [string, string];
  scene: string;
  module: string;
  phase: 'story' | 'combat' | 'victory' | 'loot' | 'explosion';
  attacks?: PendingAttack[];
  explosionLeft?: number;
  enemyAttackLeft?: number;
  specialLeft?: number[];
  loot: Record<string, number>;
  fighters: Record<string, FighterSave>;
  cooldowns: Record<string, number>;
  meditateDamage: number;
  lastSpecial: string;
  dot?: { target: string; damage: number };
  outcome?: EventOutcome;
}
const KEY = 'district17Event';
const catalogs = ['Global', 'Room', 'Outside', 'Encounters', 'Setpieces', 'Executioner'] as const;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** Save references to original event code, never function source or HTML from a save. */
export function installEventSave(core: NativeRuntime, $: JQueryStatic, doc: Document, onCasualties?: (count: number) => void): {
  pendingCasualties(): number; restore(): void; dispose(): void;
} {
  const events = core.Events as Events, engine = core.Engine;
  const view = doc.defaultView!;
  let ready = false, restoring = false, disposed = false, depth = 0;
  const outcome = createEventOutcome(core, doc);
  let trackingOutcome = false;
  let closedEvent: EventDefinition | null = null;
  let statusExpiry = new Map<string, number>(), stunExpiry = new Map<string, number>();
  let dot: EventSave['dot'];
  let attacks: Array<PendingAttack & { due: number }> = [];
  let explosionDue = 0;
  let pendingLoot: Record<string, number> | undefined;
  const timers = new Map<number, { callback: () => void; interval: number; skipDouble?: boolean; due: number }>();
  const timeouts = new Set<number>();
  const syntheticButtons = new Map<EventScene, EventScene['buttons']>();
  const resetButtons = () => { for (const [scene, buttons] of syntheticButtons) scene.buttons = buttons; syntheticButtons.clear(); };
  const invalidatedEvents = new WeakSet<EventDefinition>();
  const cooldownExpiry = new Map<string, number>();
  const cleanup: Array<() => void> = [];
  const now = () => Date.now();
  const locate = (event: EventDefinition): EventSave['path'] | null => {
    for (const name of catalogs) {
      const catalog = events[name] as Record<string, EventDefinition>;
      for (const key of Object.keys(catalog ?? {})) if (catalog[key] === event) return [name, key];
    }
    return null;
  };
  const capture = (): void => {
    const active = events.activeEvent();
    const path = active && locate(active), scene = events.activeScene;
    if ((core.World.dead && (core.Engine.activeModule === core.World || active?.scenes[scene || '']?.combat)) || !active || invalidatedEvents.has(active) || !path || typeof scene !== 'string' || !active.scenes[scene] || core.Engine.GAME_OVER) { delete core.State[KEY]; return; }
    const panel = events.eventPanel() as JQuery;
    const fighters: EventSave['fighters'] = {};
    for (const id of ['wanderer', 'enemy']) {
      const target = panel.find('#' + id), hp = target.data('hp');
      if (target.length && finite(hp)) fighters[id] = {
        hp, status: String(target.data('status') || 'none'), stunned: target.data('stunned') === true,
        statusLeft: statusExpiry.has(id) ? Math.max(0, statusExpiry.get(id)! - now()) : undefined,
        stunLeft: stunExpiry.has(id) ? Math.max(0, stunExpiry.get(id)! - now()) : undefined,
        ...(target.is('[data-boss][data-digital]') ? { digital: true as const } : {}),
      };
    }
    const loot: Record<string, number> = {};
    panel.find('.lootRow').each(function () {
      const row = $(this), item = row.data('item'), amount = row.find('.lootTake').data('numLeft');
      if (typeof item === 'string' && finite(amount) && amount > 0) loot[item] = amount;
    });
    const combat = !!active.scenes[scene].combat;
    const phase = combat ? panel.find('#fight').length ? fighters.enemy?.hp <= 0 ? attacks.some(attack => attack.source === 'wanderer') && !explosionDue ? 'combat' : active.scenes[scene].explosion ? 'explosion' : 'victory' : 'combat' : 'loot' : 'story';
    if (phase === 'victory' && !pendingLoot) pendingLoot = rollLoot(active.scenes[scene]);
    if (phase === 'victory' && pendingLoot) Object.assign(loot, pendingLoot);
    const cooldowns: Record<string, number> = {};
    panel.find('.button').each(function () {
      const target = $(this), id = this.id;
      if (!id || !target.data('onCooldown')) return;
      const remaining = Math.max(0, (cooldownExpiry.get(id) ?? now()) - now()) / 1000;
      if (remaining > 0) cooldowns[id] = remaining;
    });
    const module = ['Room', 'Outside', 'Path', 'World', 'Fabricator', 'Ship', 'Space'].find(name => core.Engine.activeModule === (core as unknown as Record<string, unknown>)[name]) || 'Room';
    const recap = outcome.snapshot();
    core.State[KEY] = { version: 1, path, scene, module, phase, loot, fighters, cooldowns,
      attacks: attacks.map(({ due, ...attack }) => ({ ...attack, left: Math.max(0, due - now()) })),
      explosionLeft: Math.max(0, explosionDue - now()),
      enemyAttackLeft: events.combatIntro
        ? (active.scenes[scene].attackDelay ?? 0) * 1000 / (engine.options.doubleTime ? 2 : 1)
        : Math.max(0, (timers.get(events._enemyAttackTimer)?.due ?? now()) - now()),
      specialLeft: (events._specialTimers ?? []).map((id: number) => Math.max(0, (timers.get(id)?.due ?? now()) - now())),
      meditateDamage: Number(events._meditateDmg) || 0, lastSpecial: String(events._lastSpecial || 'none'), ...(dot ? { dot } : {}),
      ...(recap ? { outcome: recap } : {}),
    } satisfies EventSave;
  };
  const rollLoot = (scene: EventScene): Record<string, number> => {
    const rolled: Record<string, number> = {};
    for (const [key, rule] of Object.entries(scene.loot ?? {})) if (Math.random() < rule.chance) {
      const amount = Math.floor(Math.random() * (rule.max - rule.min)) + rule.min;
      if (amount > 0) rolled[key] = amount;
    }
    return rolled;
  };
  const delay = (callback: () => void, milliseconds: number) => {
    const id = view.setTimeout(() => { timeouts.delete(id); if (!disposed) callback(); }, Math.max(0, milliseconds));
    timeouts.add(id); return id;
  };
  const nativeInterval = engine.setInterval;
  engine.setInterval = (callback, interval, skipDouble) => {
    const duration = interval / (engine.options.doubleTime && !skipDouble ? 2 : 1);
    const record = { callback, interval, skipDouble, due: now() + duration };
    const id = nativeInterval.call(engine, () => { record.due = now() + duration; callback(); }, interval, skipDouble);
    timers.set(id, record); return id;
  };
  cleanup.push(() => { engine.setInterval = nativeInterval; });
  const nativeSave = engine.saveGame;
  const saved = function () {
    if (disposed || restoring || !ready) { nativeSave.call(engine); return; }
    if (depth) return;
    capture(); nativeSave.call(engine);
  };
  engine.saveGame = saved;
  cleanup.push(() => { engine.saveGame = nativeSave; });
  const safeSave = () => {
    if (!ready || restoring || disposed || depth) return;
    const closed = closedEvent; closedEvent = null;
    try {
      if (closed && !events.activeEvent() && outcome.publish(closed.title, onCasualties)) return;
      engine.saveGame();
    } catch { /* Manual save reports storage failures; simulation must continue. */ }
  };
  const outcomeActions = new Set(['loadScene', 'buttonClick', 'getLoot', 'takeAll', 'takeEverything', 'dropStuff', 'doHeal', 'useStim', 'useWeapon']);
  const wrap = (object: Record<string, any>, key: string, before?: (args: any[]) => void) => {
    const original = object[key] as Method | undefined;
    if (typeof original !== 'function') return;
    object[key] = function (...args: any[]) {
      // Sample only synchronous event actions. Income and arrivals can tick while the panel is open.
      const settle = ready && !restoring && !trackingOutcome && outcomeActions.has(key) && events.activeEvent()
        ? outcome.capture() : undefined;
      if (settle) trackingOutcome = true;
      depth++;
      try { before?.(args); return original.apply(this, args); }
      finally {
        if (settle) { trackingOutcome = false; settle(); }
        depth--; if (!depth) safeSave();
      }
    };
    cleanup.push(() => { object[key] = original; });
  };
  for (const key of [ 'startCombat', 'startStory', 'buttonClick', 'getLoot', 'takeAll', 'takeEverything', 'dropStuff', 'doHeal', 'useShield', 'useStim', 'useWeapon', 'enemyAttack', 'dotDamage', 'endFight']) wrap(events, key);
  wrap(events, 'startEvent', args => { resetButtons(); if (args[0]) invalidatedEvents.delete(args[0]); });
  wrap(events, 'endEvent', () => { closedEvent = events.activeEvent() ?? closedEvent; });
  const nativeDie = core.World.die;
  core.World.die = function (waitForConfirmation) {
    const active = events.activeEvent(); if (active) invalidatedEvents.add(active);
    delete core.State[KEY]; return nativeDie.call(core.World, waitForConfirmation);
  };
  cleanup.push(() => { core.World.die = nativeDie; });
  const nativeLoseFight = events.loseFight;
  events.loseFight = () => nativeLoseFight.call(events, outcome.snapshot()?.gained);
  cleanup.push(() => { events.loseFight = nativeLoseFight; });
  wrap(events, 'loadScene', () => { resetButtons(); attacks = []; pendingLoot = undefined; explosionDue = 0; dot = undefined; statusExpiry.clear(); stunExpiry.clear(); cooldownExpiry.clear(); });
  wrap(events, 'setStatus', args => {
    const [target, status] = args as [JQuery, string];
    const duration = ({ enraged: events.ENRAGE_DURATION, meditation: events.MEDITATE_DURATION, boost: events.BOOST_DURATION } as Record<string, number>)[status];
    if (duration) statusExpiry.set(target.attr('id') || '', now() + duration);
  });
  const oldDamage = events.damage as Method;
  events.damage = function (fighter: JQuery, target: JQuery, damage: number | string, ...rest: any[]) {
    const attack = attacks.find(value => value.phase === 'pending' && value.source === fighter.attr('id') && value.target === target.attr('id'));
    depth++;
    try {
      if (damage === 'stun') stunExpiry.set(target.attr('id') || '', now() + events.STUN_DURATION);
      if (fighter.data('status') === 'venomous' && typeof damage === 'number' && damage >= 0) dot = { target: target.attr('id') || '', damage: Math.floor(damage / 2) };
      return oldDamage.call(this, fighter, target, damage, ...rest);
    } finally {
      if (attack) { attack.phase = 'landed'; attack.due = now() + (attack.type === 'melee' ? events._FIGHT_SPEED : 0); }
      depth--; if (!depth) safeSave();
    }
  };
  cleanup.push(() => { events.damage = oldDamage; });
  for (const [method, type, multiplier] of [['animateMelee', 'melee', 1], ['animateRanged', 'ranged', 2]] as const) {
    const original = events[method] as Method;
    events[method] = function (fighter: JQuery, damage: number | 'stun', callback?: () => void) {
      const source = fighter.attr('id') || '', target = source === 'enemy' ? 'wanderer' : 'enemy';
      const attack: typeof attacks[number] = { source, target, damage, type, phase: 'pending', due: now() + events._FIGHT_SPEED * multiplier, left: 0 };
      attacks.push(attack);
      const result = original.call(this, fighter, damage, () => {
        depth++;
        try { callback?.(); } finally { attacks = attacks.filter(value => value !== attack); depth--; if (!depth) safeSave(); }
      });
      safeSave(); return result;
    };
    cleanup.push(() => { events[method] = original; });
  }
  const nativeLoot = events.drawLoot as Method;
  events.drawLoot = function (rules: EventScene['loot']) {
    if (pendingLoot) {
      const stable: NonNullable<EventScene['loot']> = {};
      for (const [key, amount] of Object.entries(pendingLoot)) stable[key] = { min: amount, max: amount, chance: 1 };
      const result = nativeLoot.call(this, stable); pendingLoot = undefined; return result;
    }
    return nativeLoot.call(this, rules);
  };
  cleanup.push(() => { events.drawLoot = nativeLoot; });
  const nativeExplosion = events.explode as Method;
  events.explode = function (...args: any[]) { explosionDue = now() + events.EXPLOSION_DURATION; return nativeExplosion.apply(this, args); };
  cleanup.push(() => { events.explode = nativeExplosion; });
  const originalCooldown = core.Button.cooldown;
  core.Button.cooldown = function (button, option) {
    const result = originalCooldown.call(core.Button, button, option);
    if (button?.closest('.eventPanel').length && button.data('onCooldown')) {
      let seconds = typeof option === 'number' ? option : Number(button.data('cooldown')) || 0;
      if (typeof option !== 'number' && button.data('boosted')?.()) seconds /= 2;
      cooldownExpiry.set(button.attr('id') || '', now() + seconds * 1000 / (engine.options.doubleTime ? 2 : 1));
    }
    return result;
  };
  cleanup.push(() => { core.Button.cooldown = originalCooldown; });
  const observer = new view.MutationObserver(() => {
    // Fade-out callbacks remove the panel before shifting the event stack; the
    // microtask runs after both and cannot resurrect an already-closed choice.
    if (!events.activeEvent()) { resetButtons(); dot = undefined; attacks = []; pendingLoot = undefined; explosionDue = 0; statusExpiry.clear(); stunExpiry.clear(); cooldownExpiry.clear(); }
    safeSave();
  });
  const host = doc.getElementById('native-event-host') || doc.getElementById('wrapper');
  if (host) observer.observe(host, { subtree: true, childList: true, characterData: true });
  cleanup.push(() => observer.disconnect());

  function validated(value: unknown): EventSave | null {
    if (!isObject(value) || value.version !== 1 || !Array.isArray(value.path) || value.path.length !== 2 ||
      !catalogs.includes(value.path[0] as typeof catalogs[number]) || typeof value.path[1] !== 'string' ||
      typeof value.scene !== 'string' || typeof value.module !== 'string' || !['story', 'combat', 'victory', 'loot', 'explosion'].includes(String(value.phase)) ||
      !isObject(value.loot) || !isObject(value.fighters) || !isObject(value.cooldowns)) return null;
    const definition = events[value.path[0]][value.path[1]] as EventDefinition | undefined;
    if (!definition?.scenes?.[value.scene]) return null;
    if (Object.values(value.loot).some(amount => !finite(amount) || amount < 0) || Object.values(value.cooldowns).some(amount => !finite(amount) || amount < 0 || amount > 3600)) return null;
    for (const [id, fighter] of Object.entries(value.fighters)) {
      if (!['wanderer', 'enemy'].includes(id) || !isObject(fighter) || !finite(fighter.hp) || fighter.hp < 0 || typeof fighter.status !== 'string') return null;
    }
    if (value.attacks !== undefined && (!Array.isArray(value.attacks) || value.attacks.length > 8 || value.attacks.some(attack =>
      !isObject(attack) || !['wanderer', 'enemy'].includes(String(attack.source)) || !['wanderer', 'enemy'].includes(String(attack.target)) ||
      !['melee', 'ranged'].includes(String(attack.type)) || !['pending', 'landed'].includes(String(attack.phase)) ||
      !(attack.damage === 'stun' || finite(attack.damage)) || !finite(attack.left) || attack.left < 0 || attack.left > 300000))) return null;
    for (const key of ['explosionLeft', 'enemyAttackLeft']) if (value[key] !== undefined && (!finite(value[key]) || value[key] < 0 || value[key] > 3600000)) return null;
    return value as unknown as EventSave;
  }

  return {
    pendingCasualties: () => outcome.snapshot()?.casualties ?? 0,
    restore() {
      if (disposed || ready) return;
      const snapshot = validated(core.State[KEY]);
      restoring = true;
      try {
        if (!engine.GAME_OVER && events.restoreCombatDefeat()) return;
        if (snapshot?.fighters.wanderer?.hp === 0) {
          outcome.restore(snapshot.outcome);
          events.loseFight();
          return;
        }
        if (snapshot && !engine.GAME_OVER) {
          outcome.restore(snapshot.outcome);
          if (snapshot.module !== 'World' && snapshot.module !== 'Space') {
            const module = (core as unknown as Record<string, NativeRuntime['Room']>)[snapshot.module];
            if (module?.tab && engine.activeModule !== module) engine.travelTo(module);
          }
          const definition = events[snapshot.path[0]][snapshot.path[1]] as EventDefinition;
          const scene = definition.scenes[snapshot.scene];
          if (snapshot.fighters.wanderer) core.World.setHp(snapshot.fighters.wanderer.hp);
          const panel = $('<div>').attr('id', 'event').addClass('eventPanel');
          $('<div>').addClass('eventTitle').text(definition.title).appendTo(panel);
          $('<div>').attr('id', 'description').appendTo(panel); $('<div>').attr('id', 'buttons').appendTo(panel);
          events.eventStack = [definition]; definition.eventPanel = panel; events.activeScene = snapshot.scene;
          engine.keyLock = true; (engine as unknown as Record<string, unknown>).tabNavigation = false; core.Button.saveCooldown = false;
          panel.appendTo(doc.getElementById('native-event-host') || doc.getElementById('wrapper') || doc.body);
          if (snapshot.phase === 'combat' || snapshot.phase === 'explosion') {
            events.startCombat(scene);
            for (const [id, data] of Object.entries(snapshot.fighters)) {
              const target = panel.find('#' + id); target.data('hp', data.hp);
              target.data('status', data.status);
              if (data.digital === true && target.is('[data-boss]')) target.attr('data-digital', '');
              if (data.status === 'enraged' && id === 'enemy') events.startEnemyAttacks(.5);
              if (finite(data.statusLeft) && ['enraged', 'meditation', 'boost'].includes(data.status)) {
                statusExpiry.set(id, now() + data.statusLeft);
                delay(() => { if (target[0]?.isConnected) { target.data('status', 'none'); if (id === 'enemy' && data.status === 'enraged') events.startEnemyAttacks(); events.updateFighterDiv(target); safeSave(); } }, data.statusLeft);
              }
              if (data.stunned && finite(data.stunLeft)) {
                target.data('stunned', true); stunExpiry.set(id, now() + data.stunLeft);
                delay(() => { target.data('stunned', false); safeSave(); }, data.stunLeft);
              }
              events.updateFighterDiv(target);
            }
            events._meditateDmg = snapshot.meditateDamage || 0; events._lastSpecial = snapshot.lastSpecial;
            if (snapshot.dot && ['enemy', 'wanderer'].includes(snapshot.dot.target) && finite(snapshot.dot.damage)) {
              dot = snapshot.dot;
              const dotTimer = engine.setInterval(() => {
                if (disposed || !dot || !panel[0]?.isConnected) { view.clearInterval(dotTimer); return; }
                events.dotDamage(panel.find('#' + dot.target), dot.damage);
              }, events.DOT_TICK, true);
              events._dotTimer = dotTimer; cleanup.push(() => view.clearInterval(dotTimer));
            }
            const resumeInterval = (id: number, left: number | undefined, assign: (id: number) => void) => {
              const record = timers.get(id); if (!record || !finite(left)) return;
              view.clearInterval(id);
              delay(() => { if (!panel.find('#fight').length) return; assign(engine.setInterval(record.callback, record.interval, record.skipDouble)); record.callback(); safeSave(); }, left);
            };
            if ((snapshot.fighters.enemy?.hp ?? 1) <= 0) events.clearTimeouts();
            else resumeInterval(events._enemyAttackTimer, snapshot.enemyAttackLeft, id => { events._enemyAttackTimer = id; });
            if ((snapshot.fighters.enemy?.hp ?? 1) > 0) (events._specialTimers ?? []).forEach((id: number, index: number) => resumeInterval(id, snapshot.specialLeft?.[index], next => { events._specialTimers[index] = next; }));
            const finishAttack = (attack: PendingAttack) => {
              if (attack.source === 'enemy') { events.checkPlayerDeath(); return; }
              const enemy = panel.find('#enemy'), hp = Number(enemy.data('hp'));
              for (const [threshold, action] of Object.entries((scene.atHealth ?? {}) as Record<string, (fighter: JQuery) => void>)) {
                if (typeof attack.damage === 'number' && hp <= Number(threshold) && hp + attack.damage > Number(threshold)) action(enemy);
              }
              if (hp <= 0 && !events.won) { events.won = true; if (scene.explosion) events.explode(enemy, panel.find('#wanderer'), scene.explosion); else events.winFight(); }
            };
            for (const attack of snapshot.phase === 'explosion' && snapshot.explosionLeft ? [] : snapshot.attacks ?? []) {
              const record = { ...attack, due: now() + Math.max(0, attack.left) }; attacks.push(record);
              delay(() => {
                if (!panel.find('#fight').length) return;
                depth++;
                try { if (attack.phase === 'pending') events.damage(panel.find('#' + attack.source), panel.find('#' + attack.target), attack.damage, attack.type); finishAttack(attack); }
                finally { attacks = attacks.filter(value => value !== record); depth--; safeSave(); }
              }, attack.left);
            }
            if (snapshot.phase === 'explosion' && (snapshot.explosionLeft || !(snapshot.attacks ?? []).length)) {
              events.clearTimeouts();
              // Already lethal enemy attacks must still pay the original blast damage.
              explosionDue = now() + (snapshot.explosionLeft || events.EXPLOSION_DURATION);
              delay(() => { if (!panel.find('#fight').length) return; events.damage(panel.find('#enemy'), panel.find('#wanderer'), Number(scene.explosion), 'ranged', () => { if (!events.checkPlayerDeath()) events.winFight(); }); safeSave(); }, snapshot.explosionLeft || events.EXPLOSION_DURATION);
            }
          } else {
            // Draw only. loadScene() would repeat onLoad, notifications and rewards.
            const victory = snapshot.phase === 'loot' || snapshot.phase === 'victory';
            const story: EventScene = victory ? { ...scene, combat: false, text: [String(scene.deathMessage || '')] } : { ...scene };
            const loot: NonNullable<EventScene['loot']> = {};
            for (const [key, amount] of Object.entries(snapshot.loot)) loot[key] = { min: amount, max: amount, chance: 1 };
            if (scene.loot || victory) story.loot = loot; else delete story.loot;
            const defaultExit = victory && !story.buttons;
            if (defaultExit) {
              story.buttons = { leaveBtn: { text: core.translate('leave'), nextScene: typeof scene.nextScene === 'string' && scene.nextScene !== 'end' ? { 1: scene.nextScene } : 'end' } };
              // The generated leave button is part of native combat cleanup, not a
              // second reward-bearing scene; expose it to the native click resolver.
              syntheticButtons.set(scene, scene.buttons); scene.buttons = story.buttons;
            }
            events.startStory(story, victory);
            if (victory && (snapshot.module === 'World' || defaultExit)) events.drawVictoryHealing();
          }
          for (const [id, seconds] of Object.entries(snapshot.cooldowns)) {
            const target = panel.find('.button').filter(function () { return this.id === id; });
            if (target.length) core.Button.cooldown(target, seconds * (engine.options.doubleTime ? 2 : 1));
          }
          events.updateButtons();
        } else if (core.State[KEY]) delete core.State[KEY];
      } finally { restoring = false; ready = true; }
    },
    dispose() {
      if (disposed) return; disposed = true;
      resetButtons();
      for (const id of timeouts) view.clearTimeout(id); timeouts.clear();
      for (const remove of cleanup.reverse()) remove();
    },
  };
}
