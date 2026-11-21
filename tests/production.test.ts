import test from 'node:test';
import assert from 'node:assert/strict';
import type { NativeState } from '@district17/survival-engine';
import { productionReadout } from '../src/survival/production';

const translate = (key: string) => ({ wood: '废木材', hunter: '猎人', gatherer: '拾荒者', furnace: '熔炉' }[key] || key);

test('production readout preserves source periods and normalizes mixed income to ten seconds', () => {
  const state: NativeState = { income: {
    gatherer: { delay: 10, stores: { wood: 5, fur: 1 } },
    furnace: { delay: 5, stores: { wood: -1 } },
    hunter: { delay: 3, stores: { fur: 1 } },
  } };
  assert.deepEqual(productionReadout(state, translate), [
    { key: 'wood', label: '废木材', net: '+3 / 10秒', sources: [
      { label: '拾荒者', rate: '+5 / 10秒' }, { label: '熔炉', rate: '-1 / 5秒' },
    ] },
    { key: 'fur', label: 'fur', net: '+4.33 / 10秒', sources: [
      { label: '拾荒者', rate: '+1 / 10秒' }, { label: '猎人', rate: '+1 / 3秒' },
    ] },
  ]);
});

test('production readout retains consumption and balanced sources without showing negative zero', () => {
  const state: NativeState = { income: {
    gatherer: { delay: 2, stores: { wood: 1, meat: -0.001 } },
    furnace: { delay: 4, stores: { wood: -2, fur: -1 } },
  } };
  const rows = productionReadout(state, translate);
  assert.equal(rows.find(row => row.key === 'wood')?.net, '0 / 10秒');
  assert.equal(rows.find(row => row.key === 'wood')?.sources.length, 2);
  assert.equal(rows.find(row => row.key === 'meat')?.net, '-0.01 / 10秒');
  assert.equal(rows.find(row => row.key === 'meat')?.sources[0].rate, '0 / 2秒');
  assert.equal(rows.find(row => row.key === 'fur')?.net, '-2.5 / 10秒');
  assert.equal(productionReadout({ income: { tiny: { delay: 10, stores: { wood: -0.0001 } } } }, translate)[0].net, '0 / 10秒');
});

test('production readout skips malformed schedules and invalid or zero changes', () => {
  const state = { income: {
    missing: { stores: { wood: 1 } },
    zero: { delay: 0, stores: { wood: 1 } },
    negative: { delay: -1, stores: { wood: 1 } },
    infinite: { delay: Infinity, stores: { wood: 1 } },
    notANumber: { delay: NaN, stores: { wood: 1 } },
    stringDelay: { delay: '5', stores: { wood: 1 } },
    empty: { delay: 5 },
    invalid: { delay: 5, stores: { wood: NaN, fur: Infinity, meat: -Infinity, steel: '2', coal: null, leather: 0 } },
    nullSource: null,
    gatherer: { delay: 2.5, stores: { wood: 1.125 } },
  } } as unknown as NativeState;
  assert.deepEqual(productionReadout(state, translate), [
    { key: 'wood', label: '废木材', net: '+4.5 / 10秒', sources: [{ label: '拾荒者', rate: '+1.13 / 2.5秒' }] },
  ]);
  assert.deepEqual(productionReadout({}, translate), []);
});

test('production readout neither mutates saved income nor settles quantities or timers', () => {
  const state: NativeState = { stores: { wood: 40 }, income: {
    gatherer: { delay: 10, timeLeft: 3, stores: { wood: 2 } },
    furnace: { delay: 5, timeLeft: 2, stores: { wood: -1 } },
  } };
  const before = structuredClone(state);
  Object.freeze(state.stores);
  for (const source of Object.values(state.income!)) { Object.freeze(source.stores); Object.freeze(source); }
  Object.freeze(state.income);
  Object.freeze(state);
  const result = productionReadout(state, translate);
  assert.deepEqual(state, before);
  result[0].sources[0].label = 'changed display';
  assert.deepEqual(state, before);
});

test('production readout attributes shortages only to blocked outputs and keeps estimated rates', () => {
  const state: NativeState = { income: {
    charcutier: { delay: 10, stores: { wood: -5, meat: -5, 'cured meat': 1 } },
    'iron miner': { delay: 10, stores: { 'cured meat': -1, iron: 1 } },
    trader: { delay: 10, stores: { iron: 1 } },
  } };
  const shortages = new Map([
    ['charcutier', [{ material: 'wood', required: 5, available: 4.996 }]],
    ['iron miner', [{ material: 'cured meat', required: 1, available: 0.5 }]],
  ]);
  const rows = productionReadout(state, translate, 'en', shortages);
  const curedMeat = rows.find(row => row.key === 'cured meat')!;
  const iron = rows.find(row => row.key === 'iron')!;
  assert.equal(curedMeat.stopped, true, 'a consuming source cannot keep production active');
  assert.match(curedMeat.sources[0].shortages?.[0] ?? '', /0\.004 short/);
  assert.equal(curedMeat.sources[1].shortages, undefined);
  assert.equal(iron.stopped, undefined, 'another source still provides this item');
  assert.match(iron.net, /^\+2/);
  assert.match(iron.sources[0].shortages?.[0] ?? '', /cured meat.*0\.5.*1.*0\.5/);
  assert.equal(iron.sources[1].shortages, undefined);
  assert.equal(rows.find(row => row.key === 'wood')?.sources[0].shortages, undefined);
});
