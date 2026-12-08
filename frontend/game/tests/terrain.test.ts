import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerrainModel } from '../src/survival/domain/terrain';

const grid = (size = 61): string[][] => Array.from({ length: size }, () => Array<string>(size).fill('.'));
const mask = (size = 61, visible = false): boolean[][] => Array.from({ length: size }, () => Array<boolean>(size).fill(visible));

test('cartographic relief is deterministic, varied and never changes frozen map or discovery mask', () => {
  const map = grid(), explored = mask(61, true);
  map[30][30] = 'A'; map[33][54] = 'M';
  map[5][20] = ';'; map[10][20] = ',';
  const beforeMap = JSON.stringify(map), beforeMask = JSON.stringify(explored);
  map.forEach(Object.freeze); explored.forEach(Object.freeze); Object.freeze(map); Object.freeze(explored);
  const first = createTerrainModel(map).sample(explored, [30, 30]);
  const second = createTerrainModel(map).sample(explored, [30, 30]);
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify(map), beforeMap); assert.equal(JSON.stringify(explored), beforeMask);
  assert.equal(first.cells[30][30]?.elevation, 320);
  assert.equal(first.cells[33][54]?.elevation, 180);
  assert.ok(first.max - first.min > 600, 'relief needs meaningful mountain and valley separation');
  assert.ok(first.cells.some(column => column.some(cell => cell?.kind === 'mountain')));
  assert.equal(first.total, 3721); assert.equal(first.visible, 3721);
});

test('unexplored cells conceal every symbol, height, statistic and profile sample', () => {
  const map = grid(), explored = mask();
  map[30][30] = 'A'; map[24][16] = 'S'; map[31][30] = 'I';
  explored[30][30] = true;
  const model = createTerrainModel(map), frame = model.sample(explored, [30, 30]);
  assert.equal(frame.visible, 1);
  assert.equal(frame.cells[24][16], null); assert.equal(frame.cells[31][30], null);
  assert.equal(frame.profile[30], 320); assert.equal(frame.profile[31], null);
  assert.equal(frame.min, 320); assert.equal(frame.max, 320); assert.equal(frame.mean, 320);
  const empty = model.sample([], [30, 30]);
  assert.equal(empty.visible, 0); assert.equal(empty.min, 0); assert.equal(empty.max, 0); assert.equal(empty.mean, 0);
  assert.ok(empty.profile.every(value => value === null));
  // Mutating a projection cannot open the authoritative exploration mask.
  frame.cells[31][30] = frame.cells[30][30];
  assert.equal(explored[31][30], false);
  assert.equal(model.sample(explored, [30, 30]).cells[31][30], null);
});

test('all original landmark glyphs and coordinates survive the relief projection and live road changes', () => {
  const map = grid(), explored = mask(61, true);
  const markers = ['A', 'I', 'C', 'S', 'H', 'V', 'O', 'Y', 'P', 'W', 'B', 'F', 'M', 'U', 'X'];
  markers.forEach((symbol, index) => { map[index * 2][index + 1] = symbol; });
  const model = createTerrainModel(map), frame = model.sample(explored, [30, 30]);
  markers.forEach((symbol, index) => {
    const cell = frame.cells[index * 2][index + 1];
    assert.equal(cell?.glyph, symbol); assert.equal(cell?.tile, symbol);
    assert.equal(cell?.landmark, true); assert.ok(cell?.label);
  });
  const beforeHeight = frame.cells[8][5]?.elevation;
  map[8][5] = 'P'; map[9][5] = '#';
  const changed = model.sample(explored, [30, 30]);
  assert.equal(changed.cells[8][5]?.glyph, 'P');
  assert.equal(changed.cells[8][5]?.elevation, beforeHeight, 'clearing a site must not move the mountains');
  assert.equal(changed.cells[9][5]?.kind, 'road');
});

test('small or ragged old map inputs do not invent discoverable cells or crash the display', () => {
  const map = [['A', '.'], [';', ',', '.'], []];
  const frame = createTerrainModel(map).sample([[true, true], [true, true, true]], [99, -1]);
  assert.equal(frame.size, 3); assert.deepEqual(frame.position, [2, 0]);
  assert.equal(frame.total, 5); assert.equal(frame.visible, 5);
  assert.equal(frame.cells[0][2], null); assert.equal(frame.cells[2][0], null);
  assert.deepEqual(frame.profile, [320, frame.cells[1][0]?.elevation, null]);
  const empty = createTerrainModel([]).sample([], [NaN, Infinity]);
  assert.equal(empty.size, 0); assert.equal(empty.total, 0); assert.equal(empty.visible, 0);
  assert.deepEqual(empty.profile, []);
});
