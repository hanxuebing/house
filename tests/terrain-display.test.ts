import test from 'node:test';
import assert from 'node:assert/strict';
import { TerrainDisplay } from '../src/survival/render/terrain-display';
import { createTerrainModel } from '../src/survival/domain/terrain';

test('responsive map keeps square cells and correct click coordinates across zoom, resize and device pixel ratios', () => {
  const calls: Array<{ name: string; args: unknown[] }> = [];
  const context = new Proxy({} as CanvasRenderingContext2D, {
    get: (_target, name) => (...args: unknown[]) => calls.push({ name: String(name), args }),
    set: () => true,
  });
  let width = 960, height = 480;
  const canvas = { width: 0, height: 0, getContext: () => context,
    ownerDocument: { defaultView: { devicePixelRatio: 2 } },
    getBoundingClientRect: () => ({ left: 40, top: 60, width, height }),
  } as unknown as HTMLCanvasElement;
  const map = Array.from({ length: 61 }, () => Array.from({ length: 61 }, () => '.'));
  map[30]![30] = 'A'; map[20]![20] = 'W';
  const mask = map.map(column => column.map(() => false)); mask[30]![30] = true;
  const model = createTerrainModel(map), display = new TerrainDisplay(canvas);
  for (const zoom of [1, 2, 4]) {
    display.draw(model.sample(mask, [30, 30]), 0, { zoom, motion: false });
    assert.equal(canvas.width, width * 2); assert.equal(canvas.height, height * 2);
    const player = calls.filter(call => call.name === 'fillText' && call.args[0] === '@').at(-1)!;
    const px = Number(player.args[1]), py = Number(player.args[2]);
    assert.deepEqual(display.hitTest(40 + px, 60 + py), [30, 30]);
    assert.equal(display.hitTest(40, 60), null, 'axis margin never becomes a movement target');
    assert.equal(calls.some(call => call.name === 'fillText' && call.args[0] === 'W'), false, 'unexplored landmarks stay concealed');
  }
  width = 600; height = 500;
  display.draw(model.sample(mask, [60, 60]), 0, { zoom: 4 });
  const player = calls.filter(call => call.name === 'fillText' && call.args[0] === '@').at(-1)!;
  assert.deepEqual(display.hitTest(40 + Number(player.args[1]), 60 + Number(player.args[2])), [60, 60]);
  assert.equal(canvas.width, 1200); assert.equal(canvas.height, 1000);
  display.destroy(); assert.equal(display.hitTest(340, 310), null);
});

test('subtle radar and its trail follow the player and disappear when motion is disabled', () => {
  const calls: Array<{ name: string; args: unknown[] }> = [];
  const context = new Proxy({} as CanvasRenderingContext2D, {
    get: (_target, name) => (...args: unknown[]) => calls.push({ name: String(name), args }),
    set: () => true,
  });
  const canvas = { width: 0, height: 0, getContext: () => context,
    ownerDocument: { defaultView: { devicePixelRatio: 1 } },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 480 }),
  } as unknown as HTMLCanvasElement;
  const map = Array.from({ length: 61 }, () => Array.from({ length: 61 }, () => '.'));
  const mask = map.map(column => column.map(() => true));
  const model = createTerrainModel(map), display = new TerrainDisplay(canvas);
  for (const position of [[30, 30], [60, 60]] as [number, number][]) {
    calls.length = 0;
    display.draw(model.sample(mask, position), 7, { motion: true });
    const player = calls.find(call => call.name === 'fillText' && call.args[0] === '@')!;
    const trail = calls.filter(call => call.name === 'arc' && Number(call.args[3]) !== 0);
    assert.equal(trail.length, 16);
    for (const arc of trail) assert.deepEqual(arc.args.slice(0, 2), player.args.slice(1, 3));
    calls.length = 0;
    display.draw(model.sample(mask, position), 7, { motion: false });
    assert.equal(calls.filter(call => call.name === 'arc').length, 2, 'only the existing static range rings remain');
  }
  display.destroy();
});

test('recently scanned terrain is clearer, while landmarks and static mode remain readable', () => {
  const glyphs: Array<{ text: string; alpha: number }> = [];
  let alpha = 1;
  const context = new Proxy({} as CanvasRenderingContext2D, {
    get: (_target, name) => (...args: unknown[]) => {
      if (name === 'fillText') glyphs.push({ text: String(args[0]), alpha });
    },
    set: (_target, name, value) => { if (name === 'globalAlpha') alpha = Number(value); return true; },
  });
  const canvas = { width: 0, height: 0, getContext: () => context,
    ownerDocument: { defaultView: { devicePixelRatio: 1 } },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 480 }),
  } as unknown as HTMLCanvasElement;
  const map = Array.from({ length: 61 }, () => Array.from({ length: 61 }, () => '.'));
  map[31][30] = '#'; map[32][30] = 'H'; map[29][30] = 'W';
  const mask = map.map(column => column.map(() => true)); mask[29][30] = false;
  const frame = createTerrainModel(map).sample(mask, [30, 30]), display = new TerrainDisplay(canvas);
  display.draw(frame, 5, { motion: true });
  const fresh = glyphs.find(glyph => glyph.text === '#')!.alpha;
  glyphs.length = 0;
  display.draw(frame, 15, { motion: true });
  const aged = glyphs.find(glyph => glyph.text === '#')!.alpha;
  assert.ok(fresh > .99 && aged < .65 && aged >= .52);
  assert.ok(glyphs.find(glyph => glyph.text === 'H')!.alpha >= .8);
  assert.equal(glyphs.find(glyph => glyph.text === '@')!.alpha, 1);
  assert.equal(glyphs.some(glyph => glyph.text === 'W'), false);
  glyphs.length = 0;
  display.draw(frame, 15, { motion: false });
  assert.equal(glyphs.find(glyph => glyph.text === '#')!.alpha, 1);
  display.destroy();
});

test('depleted outpost glyphs use the Field Log warning color without tinting fresh ones', () => {
  const glyphs: Array<{ text: string; color: unknown }> = [];
  let color: unknown;
  const context = new Proxy({} as CanvasRenderingContext2D, {
    get: (_target, name) => (...args: unknown[]) => {
      if (name === 'fillText') glyphs.push({ text: String(args[0]), color });
    },
    set: (_target, name, value) => { if (name === 'fillStyle') color = value; return true; },
  });
  const canvas = { width: 0, height: 0, getContext: () => context,
    ownerDocument: { defaultView: { getComputedStyle: () => ({
      getPropertyValue: (name: string) => name === '--attention-color' ? ' #e67c7c ' : '',
    }) } },
    getBoundingClientRect: () => ({ width: 960, height: 480 }),
  } as unknown as HTMLCanvasElement;
  const map = Array.from({ length: 61 }, () => Array.from({ length: 61 }, () => '.'));
  map[31][30] = map[32][30] = map[33][30] = 'P';
  const mask = map.map(column => column.map(() => true)); mask[33][30] = false;
  const frame = createTerrainModel(map).sample(mask, [30, 30], x => x !== 31);
  const display = new TerrainDisplay(canvas);
  display.draw(frame, 0, { motion: false });
  assert.deepEqual(glyphs.filter(glyph => glyph.text === 'P').map(glyph => glyph.color), ['#d2e7a8', '#e67c7c']);
  display.destroy();
});
