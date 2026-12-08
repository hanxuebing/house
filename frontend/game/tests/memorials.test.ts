import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memorialCount, reconcileSociety } from '../src/survival/domain/society';
import { GRAVE_ART, GRAVE_SITES, CampMemorials, graveStyleOrder, gravePixels } from '../src/survival/render/memorials';
import { radialFireLightAt } from '../src/survival/domain/radial-fire';
import { CAMP_FRAME } from '../src/survival/render/scene-frame';
import type { SurvivalState } from '../src/survival/domain/types';

test('memorials survive saves and new arrivals, and stop at twelve', () => {
  let state: SurvivalState = {};
  reconcileSociety(state, 8, 42);
  assert.equal(memorialCount(state.emberSociety), 0);
  reconcileSociety(state, 5);
  assert.equal(memorialCount(state.emberSociety), 3);
  state = JSON.parse(JSON.stringify(state));
  reconcileSociety(state, 20);
  assert.equal(memorialCount(state.emberSociety), 3);
  reconcileSociety(state, 0);
  assert.equal(memorialCount(state.emberSociety), 12);
  assert.equal(memorialCount(undefined), 0);
});

test('grave rendering is sparse, stable and resets when switching saves', () => {
  const stones: any[] = [];
  const scene: any = { add: {
    container: () => ({ add() {} }),
    graphics: () => {
      const stone = { x: 0, y: 0, alpha: 1, art: [] as unknown[], visible: true,
        destroy() { this.visible = false; },
        setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
        fillStyle(color: number, alpha: number) { this.art.push([color, alpha]); return this; },
        fillRect(...rect: number[]) { this.art.push(rect); return this; },
        setInteractive() { return Object.assign(this, { input: { enabled: true } }); },
        on() { return this; },
        setAlpha(alpha: number) { this.alpha = alpha; return this; },
        setVisible(v: boolean) { this.visible = v; return this; } };
      stones.push(stone); return stone;
    },
  } };
  const graves = new CampMemorials(scene);
  graves.update(0); assert.equal(stones.length, 0);
  graves.update(100); assert.equal(stones.length, 12);
  graves.updateLighting(true, .25, 0, 1);
  for (const stone of stones) {
    const exposure = radialFireLightAt(stone.x - CAMP_FRAME.scrollX, stone.y - 28, .25);
    assert.ok(stone.alpha > exposure, 'low fire reveals the plank edges');
  }
  assert.equal(GRAVE_ART.length, 12);
  assert.equal(new Set(stones.map(s => JSON.stringify(s.art))).size, 12);
  assert.equal(GRAVE_SITES.filter(([x]) => x < 0).length, 6);
  assert.ok(GRAVE_SITES.every(([x, y], i) => {
    const onOuterBank = i % 2 === 0 ? x < 0 : x > 960;
    const insideFrame = x >= CAMP_FRAME.scrollX + 40 && x <= CAMP_FRAME.scrollX + CAMP_FRAME.width - 40;
    const onGround = i < 6 ? y >= 550 && y < 600 : y >= 600 && y <= CAMP_FRAME.height - 10;
    return onOuterBank && insideFrame && onGround;
  }));
  graves.update(2); assert.equal(stones.filter(s => s.visible).length, 2);
  graves.update(undefined); assert.equal(stones.filter(s => s.visible).length, 0);
  graves.update(12); assert.equal(stones.length, 12);
  const initial = stones.map(s => s.art);
  graves.update(12, 99);
  assert.equal(stones.filter(s => s.visible).length, 12);
  assert.notDeepEqual(stones.slice(12).map(s => s.art), initial);
  graves.update(12, 99); assert.equal(stones.length, 24);
});

test('style shuffle is unique, repeatable and varies by save seed', () => {
  assert.equal(new Set(graveStyleOrder(42)).size, 12);
  assert.deepEqual(graveStyleOrder(42), graveStyleOrder(42));
  assert.notDeepEqual(graveStyleOrder(42), graveStyleOrder(99));
});

test('fallback wooden markers use sparse glyph ink and meet the site baseline', () => {
  for (let style = 0; style < 12; style++) {
    const pixels = gravePixels(style);
    assert.ok(pixels.length > 80);
    assert.ok(pixels.every(p => Number.isInteger(p.x) && Number.isInteger(p.y) && p.y < 0));
    assert.equal(Math.max(...pixels.map(p => p.y)), -1);
    assert.ok(pixels.some(p => p.alpha === .15));
    assert.ok(pixels.some(p => p.alpha > .48));
    assert.ok(pixels.length < 9 * 6 * 7 * 8 / 2);
  }
});

test('outer memorial sites receive attenuated fire exposure in the scene coordinate space', () => {
  const exposures = GRAVE_SITES.map(([x, y]) => ({
    cold: radialFireLightAt(x - CAMP_FRAME.scrollX, y, 0),
    warm: radialFireLightAt(x - CAMP_FRAME.scrollX, y, 1),
  }));
  assert.ok(exposures.every(e => e.warm >= e.cold));
  assert.ok(exposures.some(e => e.warm > e.cold + .05));
  assert.ok(exposures.every(e => e.warm < .4));
});
