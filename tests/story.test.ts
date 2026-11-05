import test from 'node:test';
import assert from 'node:assert/strict';
import { storyChapter } from '../src/survival/domain/story';
import type { NativeState } from '@district17/survival-engine';

test('stories reveal only the reached phase, using existing progress without changing the save', () => {
  const state: NativeState = { game: { fire: { value: 0 }, builder: { level: -1 } }, stores: {} };
  assert.equal(storyChapter(state, 'room').id, 'shelter');
  state.game!.builder!.level = 0;
  assert.equal(storyChapter(state, 'room').id, 'shelter', 'firelight precedes the stranger’s arrival');
  state.game!.builder!.level = 1;
  assert.equal(storyChapter(state, 'room').id, 'company');
  state.game!.buildings = { hut: 1 };
  assert.equal(storyChapter(state, 'outside').id, 'settlement');
  state.stores!.compass = 1;
  assert.equal(storyChapter(state, 'path').id, 'roads');
  state.features = { location: { world: true, spaceShip: true } };
  assert.equal(storyChapter(state, 'ship').id, 'departure');
  const saved = JSON.stringify(state);
  assert.equal(storyChapter(state, 'space').id, 'flight');
  assert.equal(JSON.stringify(state), saved);
  assert.equal(storyChapter({}, 'room').id, 'shelter', 'fresh/replaced saves must not inherit another run’s story');
});

test('an extinguished fire or spent compass does not rewind an already reached story phase', () => {
  assert.equal(storyChapter({ game: { builder: { level: 4 }, fire: { value: 0 } } }, 'room').id, 'company');
  assert.equal(storyChapter({ stores: { compass: 0 }, features: { location: { world: true } } }, 'room').id, 'roads');
});
