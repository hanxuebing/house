import test from 'node:test';
import assert from 'node:assert/strict';
import { FireHeatTransition, FIRE_HEAT_SECONDS } from '../src/survival/domain/fire-heat';

test('fuel increases and cooling reach their targets smoothly after one second', () => {
  const transition = new FireHeatTransition();
  assert.equal(FIRE_HEAT_SECONDS, 1);
  assert.equal(transition.update(.25, 0, true), .25);
  for (const [target, start] of [[1, .25], [0, 1]] as const) {
    assert.equal(transition.update(target, .1, true), start, 'the new target cannot jump the displayed heat');
    let previous: number = start;
    for (let frame = 1; frame <= 10; frame++) {
      const value = transition.update(target, .1, true);
      assert.ok(target > start ? value >= previous : value <= previous);
      if (frame === 5) assert.ok(Math.abs(value - (start + target) / 2) < 1e-12);
      if (frame < 10) assert.notEqual(value, target);
      else assert.equal(value, target, 'ten 100ms frames settle exactly at one second');
      previous = value;
    }
  }
});

test('retargeting continues from the displayed exposure without a jump', () => {
  const transition = new FireHeatTransition();
  transition.update(.25, 0, true);
  transition.update(1, 0, true);
  const partial = transition.update(1, .4, true);
  assert.ok(partial > .25 && partial < 1);
  assert.equal(transition.update(.1, .1, true), partial);
  const midpoint = transition.update(.1, .5, true);
  assert.ok(Math.abs(midpoint - (partial + .1) / 2) < 1e-12);
  assert.equal(transition.update(.1, .5, true), .1);
});

test('zero and invalid frame deltas leave an active transition frozen', () => {
  const transition = new FireHeatTransition();
  transition.update(0, 0, true);
  transition.update(1, 0, true);
  const partial = transition.update(1, .35, true);
  for (const delta of [0, -.1, NaN, Infinity]) assert.equal(transition.update(1, delta, true), partial);
  assert.equal(transition.update(1, .65, true), 1);
});

test('loaded fire, reduced motion and the first ignition use the authoritative heat immediately', () => {
  const loaded = new FireHeatTransition();
  assert.equal(loaded.update(.75, .1, true), .75);
  loaded.update(.25, 0, true);
  assert.equal(loaded.update(.25, .1, false), .25);
  assert.equal(loaded.update(.25, .1, true), .25);
  const firstIgnition = new FireHeatTransition();
  firstIgnition.update(0, 0, true);
  assert.equal(firstIgnition.update(.75, .1, true, true), .75, 'the existing ignition reveal owns its timing');
  assert.equal(firstIgnition.update(.75, .1, true), .75);
});

test('heat inputs stay finite and within the visual range', () => {
  const transition = new FireHeatTransition();
  assert.equal(transition.update(2, 0, true), 1);
  assert.equal(transition.update(-1, 0, false), 0);
  assert.equal(transition.update(NaN, 0, false), 0);
  assert.equal(transition.update(Infinity, 0, false), 0);
});
