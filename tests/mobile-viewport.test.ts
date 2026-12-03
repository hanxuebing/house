import assert from 'node:assert/strict';
import test from 'node:test';
import { viewportIsZoomed, viewportScale } from '../src/game/mobile-viewport';

test('fixed game viewport computes a stable stage scale', () => {
  assert.equal(viewportScale(390, 844), 390 / 1600);
  assert.equal(viewportScale(0, 844), 1);
  assert.equal(viewportScale(Number.NaN, 844), 1);
});

test('pinch zoom is treated as transient visual viewport state', () => {
  assert.equal(viewportIsZoomed({ scale: 1 } as VisualViewport), false);
  assert.equal(viewportIsZoomed({ scale: 1.01 } as VisualViewport), false);
  assert.equal(viewportIsZoomed({ scale: 1.02 } as VisualViewport), true);
  assert.equal(viewportIsZoomed(null), false);
});
