import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { EventDefinition } from '@district17/survival-engine';
import { createTranslator } from '../../../shared/survival-engine/translation';
import { EVENT_ARTWORKS, eventIllustration } from '../src/survival/ui/event-illustration';

test('every event illustration resolves to a packaged image and bounded local effects', () => {
  assert.equal(Object.keys(EVENT_ARTWORKS).length, 58);
  for (const art of Object.values(EVENT_ARTWORKS)) {
    const image = readFileSync(new URL('../public' + art.src, import.meta.url));
    assert.equal(image.readUInt16BE(0), 0xffd8, 'each scene ships a real JPEG');
    assert.ok(image.length < 1_000_000, 'event artwork stays under one megabyte per scene');
    assert.ok(art.light.every(position => position >= 0 && position <= 100));
  }
});

test('event artwork follows translated subjects and scene changes without executing gameplay', () => {
  const translate = (text: string) => ({
    Fire: '火灾', 'The Nomad': '游牧商人', 'A Damp Cave': '潮湿地下管廊', 'The Sulphur Mine': '化学库',
  })[text] || text;
  let settled = 0;
  const event: EventDefinition = { title: '游牧商人', scenes: {
    start: { text: ['有人来了'], onLoad() { settled++; } },
    found: { reward: { wood: 10 }, onLoad() { settled++; } },
  } };
  assert.equal(eventIllustration(event, event.scenes.start, translate), 'trader');
  assert.equal(eventIllustration(event, event.scenes.found, translate), 'supplies');
  assert.equal(eventIllustration({ ...event, title: '火灾' }, {}, translate), 'fire');
  assert.equal(eventIllustration({ ...event, title: '潮湿地下管廊' }, {}, translate), 'cave');
  assert.equal(eventIllustration({ ...event, title: 'The Sulphur Mine' }, {}, translate), 'chemical-depot');
  assert.equal(eventIllustration({ ...event, title: '化学库' }, { combat: true, loot: {} }, translate), 'chemical-depot');
  assert.equal(eventIllustration({ ...event, title: 'A Snarling Beast' }, { combat: true, loot: {} }, translate), 'beast', 'combat loot must not replace the live threat illustration');
  assert.equal(eventIllustration({ ...event, title: 'A Strange Bird' }, { combat: true }, translate), 'wild-encounter');
  assert.equal(eventIllustration({ ...event, title: 'The Iron Mine' }, { combat: true, enemy: 'beastly matriarch' }, translate), 'beast');
  assert.equal(eventIllustration({ ...event, title: 'A Destroyed Village' }, { combat: true, enemy: 'mechanical quadruped' }, translate), 'beast');
  assert.equal(eventIllustration({ ...event, title: 'A Crashed Ship' }, {}, translate), 'ship');
  assert.equal(eventIllustration({ ...event, title: 'A Ravaged Battleship' }, {}, translate), 'mothership');
  assert.equal(eventIllustration({ ...event, title: 'Medical Wing' }, {}, translate), 'mothership-interior');
  assert.equal(eventIllustration({ ...event, title: '扩展事件' }, { combat: true }, translate), 'raid');
  assert.equal(eventIllustration({ ...event, title: '扩展事件' }, undefined, translate), 'signal');
  assert.equal(eventIllustration(null, undefined, translate), null);
  assert.equal(settled, 0, 'drawing never repeats event rewards or onLoad callbacks');
});

test('the ruined trap reveals the mech wreck only when tracking succeeds', () => {
  const translate = (text: string) => text === 'A Ruined Trap' ? '损毁的感应陷阱' : text;
  const event: EventDefinition = { title: translate('A Ruined Trap'), scenes: {
    start: {},
    nothing: {},
    catch: { reward: { fur: 100, meat: 100, teeth: 10 } },
  } };
  assert.equal(eventIllustration(event, event.scenes.start, translate), 'trap');
  assert.equal(eventIllustration(event, event.scenes.nothing, translate), 'trap');
  assert.equal(eventIllustration(event, event.scenes.catch, translate), 'trap-wreck');
});

test('engineering blueprints use scene artwork ahead of generic loot artwork in both languages', () => {
  for (const locale of ['zh-Hans', 'en'] as const) {
    const translate = createTranslator(locale);
    const blueprintLoot = { loot: { 'hypo blueprint': { min: 1, max: 1, chance: 1 } } };
    const event: EventDefinition = {
      title: translate('Engineering Wing'),
      scenes: { start: {}, '5-2': {}, '6': blueprintLoot, '7-intro': {} },
    };
    assert.equal(eventIllustration(event, event.scenes['6'], translate), 'engineering-blueprints');
    assert.equal(eventIllustration(event, event.scenes['5-2'], translate), 'engineering-workshop');
    assert.equal(eventIllustration(event, event.scenes['7-intro'], translate), 'engineering-workshop');
    assert.equal(eventIllustration({ ...event, title: translate('Medical Wing') }, blueprintLoot, translate), 'supplies');
  }
});

test('the wastewater plant moves from the exterior into the caretaker’s lesson in both languages', () => {
  for (const locale of ['zh-Hans', 'en'] as const) {
    const translate = createTranslator(locale);
    const event: EventDefinition = { title: translate('A Murky Swamp'), scenes: { start: {}, cabin: {}, talk: {} } };
    assert.equal(eventIllustration(event, event.scenes.start, translate), 'swamp');
    assert.equal(eventIllustration(event, event.scenes.cabin, translate), 'swamp-caretaker');
    assert.equal(eventIllustration(event, event.scenes.talk, translate), 'swamp-ration-lesson');
  }
});

test('scene artwork remains in place while the raid, park and engine room offer loot', () => {
  const cases = [
    ['event.camp.raid.title', 'start', 'raid'],
    ['A Deserted Town', 'c6', 'district-park-basket'],
    ['Engineering Wing', '2-2', 'engineering-engine-room'],
  ] as const;
  for (const locale of ['zh-Hans', 'en'] as const) {
    const translate = createTranslator(locale);
    for (const [title, id, expected] of cases) {
      const scene = { loot: { wood: { min: 1, max: 1, chance: 1 } } };
      const event: EventDefinition = { title: translate(title), scenes: { [id]: scene } };
      assert.equal(eventIllustration(event, scene, translate), expected);
    }
  }
});

test('the patrol mothership switches from its exterior to corridors and the elevator hall', () => {
  const translate = createTranslator('zh-Hans');
  const title = translate('A Ravaged Battleship');
  const intro: EventDefinition = { title, scenes: { start: {}, '1': {}, '5': {} } };
  const hall: EventDefinition = { title, scenes: {
    start: { buttons: { engineering: { text: 'engineering', nextEvent: 'executioner-engineering' } } },
  } };
  assert.equal(eventIllustration(intro, intro.scenes.start, translate), 'mothership');
  assert.equal(eventIllustration(intro, intro.scenes['1'], translate), 'mothership-interior');
  assert.equal(eventIllustration(intro, intro.scenes['5'], translate), 'mothership-entry');
  assert.equal(eventIllustration(hall, hall.scenes.start, translate), 'mothership-entry');
});

test('the camp mech beast attack keeps its own artwork when it grants salvage', () => {
  for (const locale of ['zh-Hans', 'en'] as const) {
    const translate = createTranslator(locale);
    const scene = { reward: { fur: 100, meat: 100, teeth: 10 } };
    const event = { title: translate('event.camp.beastAttack.title'), scenes: { start: scene } };
    assert.equal(eventIllustration(event, scene, translate), 'beast-attack');
    assert.equal(eventIllustration({ ...event, title: 'A Beast Attack' }, scene, translate), 'beast-attack');
  }
});

test('the visiting craftswoman has her own portrait throughout the event in both languages', () => {
  for (const [locale, title] of [
    ['zh-Hans', '来历不明的女工匠'],
    ['en', 'The mysterious craftswoman'],
  ] as const) {
    const translate = createTranslator(locale);
    const event: EventDefinition = {
      title: translate('event.campExtra.shadyRepairer.title'),
      scenes: { start: {}, build: {}, steal: {} },
    };
    assert.equal(event.title, title);
    for (const scene of Object.values(event.scenes)) {
      assert.equal(eventIllustration(event, scene, translate), 'craftswoman');
    }
    assert.equal(eventIllustration({ ...event, title: 'The Shady Builder' }, event.scenes.start, translate), 'craftswoman');
    assert.equal(eventIllustration({ ...event, title: translate('The Nomad') }, event.scenes.start, translate), 'trader');
  }
});
