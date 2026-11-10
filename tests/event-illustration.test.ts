import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { EventDefinition } from '@district17/survival-engine';
import { createTranslator } from '../src/survival/engine/translation';
import { EVENT_ARTWORKS, eventIllustration } from '../src/survival/ui/event-illustration';

test('every event illustration resolves to a packaged image and bounded local effects', () => {
  assert.equal(Object.keys(EVENT_ARTWORKS).length, 20);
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
