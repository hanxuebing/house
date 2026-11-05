import test from 'node:test';
import assert from 'node:assert/strict';
import { nightSkyFrame } from '../src/survival/domain/night-sky';

test('night atmosphere is deterministic while its visual seed changes the sky and flight routes', () => {
  const before = nightSkyFrame(12.25, 1729);
  assert.deepEqual(nightSkyFrame(12.25, 1729), before);
  assert.notDeepEqual(nightSkyFrame(12.25, 1730), before);
  assert.ok(nightSkyFrame(0, 1729).drones.some(drone => drone.alpha > .5), 'a flight is already underway at first render');
  assert.deepEqual(nightSkyFrame(Number.NaN, Number.NaN), nightSkyFrame(0, 0));
  assert.deepEqual(nightSkyFrame(-10, 5), nightSkyFrame(0, 5));
  assert.deepEqual(nightSkyFrame(Infinity, 5), nightSkyFrame(0, 5));
  assert.deepEqual(nightSkyFrame(Number.MAX_VALUE, 5), nightSkyFrame(1e9, 5));
});

test('stars stay anchored while brightness and broad glow breathe independently', () => {
  const a = nightSkyFrame(0, 85).stars, b = nightSkyFrame(2, 85).stars;
  assert.equal(a.length, 55);
  assert.equal(new Set(a.map(star => star.id)).size, 55);
  assert.equal(a.filter(star => star.size > 1.5).length, 6);
  assert.deepEqual(a.map(({id,x,y,size,color}) => ({id,x,y,size,color})), b.map(({id,x,y,size,color}) => ({id,x,y,size,color})));
  assert.ok(a.some((star,index) => Math.abs(star.alpha - b[index]!.alpha) > .1));
  assert.ok(a.some((star,index) => Math.abs(star.halo - b[index]!.halo) > .1));
  for (const star of [...a, ...b]) {
    assert.ok(star.x >= 0 && star.x <= 1506 && star.y >= 0 && star.y < 250);
    assert.ok(star.alpha >= .15 && star.alpha <= 1 && star.halo >= 0 && star.halo <= 1);
  }
});

test('successive flights vary direction, depth and bank, with smooth bounded motion and downward scans', () => {
  const directions = new Set<number>(), depths = new Set<number>();
  let banks = 0;
  for (let time = 0; time <= 600; time += .5) {
    const frame = nightSkyFrame(time, 41), next = nightSkyFrame(time + .01, 41);
    assert.ok(frame.drones.length <= 3, 'flight density stays bounded');
    for (const drone of frame.drones) {
      for (const value of Object.values(drone)) assert.ok(Number.isFinite(value));
      assert.ok(drone.x >= -125 && drone.x <= 1631);
      assert.ok(drone.y >= 15 && drone.y <= 210);
      assert.ok(drone.scale >= .55 && drone.scale <= 1.15);
      assert.ok(drone.alpha >= 0 && drone.alpha <= 1);
      assert.ok(drone.scanAlpha >= 0 && drone.scanAlpha <= 1);
      assert.ok(drone.scanY >= 400 && drone.scanY <= 580 && drone.scanY > drone.y);
      assert.ok(Math.abs(drone.angle) <= .4);
      const future = next.drones.find(candidate => candidate.id === drone.id);
      if (future) {
        directions.add(Math.sign(future.x - drone.x));
        assert.ok(Math.hypot(future.x - drone.x, future.y - drone.y) < 2, 'body follows a continuous trajectory');
        assert.ok(Math.abs(future.angle - drone.angle) < .01, 'bank does not snap between frames');
        assert.ok(Math.abs(future.scanX - drone.scanX) < 3, 'scanner sweeps continuously');
        assert.ok(Math.abs(future.alpha - drone.alpha) < .03, 'edge entrances and exits fade smoothly');
      }
      if (Math.abs(drone.angle) > .05) banks++;
      depths.add(Math.round(drone.scale * 1000));
    }
  }
  assert.deepEqual(directions, new Set([-1, 1]));
  assert.ok(depths.size > 15);
  assert.ok(banks > 100);
});

test('large elapsed times retain finite bounded frame size without replaying prior flights', () => {
  for (const seconds of [1e3, 1e5, 1e7, 1e9]) {
    const frame = nightSkyFrame(seconds, 0xffffffff);
    assert.equal(frame.stars.length, 55);
    assert.ok(frame.drones.length <= 3);
    for (const element of [...frame.stars, ...frame.drones]) {
      for (const value of Object.values(element)) assert.ok(Number.isFinite(value));
    }
  }
});
