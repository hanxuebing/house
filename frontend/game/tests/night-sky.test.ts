import test from 'node:test';
import assert from 'node:assert/strict';
import { CITY_BLAST_SLOTS, cityBlastFrames, cityHorizonFrame, nightSkyFrame } from '../src/survival/domain/night-sky';

test('city blasts are irregular, slightly more frequent than meteors, and leave sustained fire and spreading haze', () => {
  const sites = [{x:110,y:380}, {x:474,y:217}, {x:614,y:305}];
  const starts = new Map<number, number>();
  const locations = new Set<number>();
  for (let time = 0; time < 1800; time += .1) {
    const frames = cityBlastFrames(time, 41, sites);
    assert.ok(frames.length <= CITY_BLAST_SLOTS);
    assert.equal(new Set(frames.map(frame => frame.id % CITY_BLAST_SLOTS)).size, frames.length);
    for (const frame of frames) {
      if (starts.has(frame.id)) continue;
      starts.set(frame.id, time);
      locations.add(frame.x);
    }
  }
  const times = [...starts.values()];
  assert.ok(times.length >= 71 && times.length <= 73, 'about 2.4 blasts per minute against two meteors');
  assert.equal(locations.size, sites.length);
  const intervals = times.slice(1).map((time, index) => time - times[index]!);
  assert.ok(intervals.every(interval => interval > 10 && interval < 40));
  assert.ok(new Set(intervals.map(Math.round)).size > 10);
  const first = times[0]!;
  const frameAt = (age: number) => cityBlastFrames(first + age, 41, sites).find(frame => frame.id === 0);
  const ignition = frameAt(.08)!;
  const dust = frameAt(1)!;
  const drifting = frameAt(5)!;
  const haze = frameAt(37)!;
  assert.ok(ignition.flash > .5);
  assert.equal(dust.flash, 0);
  assert.ok(dust.dust > .3);
  assert.ok(drifting.smoke[0]!.y < dust.smoke[0]!.y && drifting.smoke[0]!.alpha > .1);
  assert.ok(haze.fog.some(bank => bank.width > 80 && bank.alpha > .08));
  assert.ok(haze.fire > .1 && haze.smoke.some(puff => puff.alpha > .08));
  assert.equal(frameAt(77)?.fire ?? 0, 0);
  assert.equal(frameAt(89), undefined);
  assert.ok(cityBlastFrames(first + 38, 41, sites).length > 1);
  assert.deepEqual(frameAt(.08), ignition);
  assert.notDeepEqual(cityBlastFrames(first + .08, 42, sites)[0], ignition);
  assert.deepEqual(cityBlastFrames(first + .08, 41, []), []);
});

test('the horizon wavers in place and only jolts during a nearby flash', () => {
  const sites = [{x:478,y:221}];
  const values = Array.from({length:40}, (_, index) => cityHorizonFrame(index / 10, 41, [], true));
  assert.ok(new Set(values.map(frame => frame.alpha)).size > 30);
  assert.ok(values.every(frame => frame.shakeX === 0 && frame.shakeY === 0 && Math.abs(frame.lift) < 4));
  let time = 5;
  while (!cityBlastFrames(time, 41, sites).length) time += .025;
  const moments = Array.from({length:10}, (_, index) => time + index * .055);
  const jolts = moments.map(at => cityHorizonFrame(at, 41, cityBlastFrames(at, 41, sites), true));
  assert.ok(jolts.some(frame => Math.abs(frame.shakeX) > 1));
  assert.ok(jolts.every(frame => Math.abs(frame.shakeX) <= 3 && Math.abs(frame.shakeY) <= 1.6));
  const settled = cityHorizonFrame(time + .8, 41, cityBlastFrames(time + .8, 41, sites), true);
  assert.ok(settled.shakeX === 0 && settled.shakeY === 0);
  const paused = cityHorizonFrame(time, 41, cityBlastFrames(time, 41, sites), false);
  assert.deepEqual(paused, {alpha:.86, lift:0, shakeX:0, shakeY:0});
});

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
  for (let time = 0; time <= 1800; time += .5) {
    const frame = nightSkyFrame(time, 41), next = nightSkyFrame(time + .01, 41);
    assert.ok(frame.drones.length <= 1, 'the quieter sky never stacks flybys');
    for (const drone of frame.drones) {
      for (const value of Object.values(drone)) assert.ok(Number.isFinite(value));
      assert.ok(drone.x >= -125 && drone.x <= 1631);
      assert.ok(drone.y >= -64 && drone.y <= 270, 'aircraft enter through the top or side sky, not the ground');
      assert.ok(drone.scale >= .55 && drone.scale <= 1.15);
      assert.ok(drone.alpha >= 0 && drone.alpha <= 1);
      assert.ok(drone.scanAlpha >= 0 && drone.scanAlpha <= 1);
      assert.ok(drone.scanY >= 400 && drone.scanY <= 580 && drone.scanY > drone.y);
      assert.ok(drone.scanX - drone.scanWidth >= 8 && drone.scanX + drone.scanWidth <= 1498, 'the whole scan footprint stays on visible ground');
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

test('flybys leave irregular quiet gaps and use crossing, returning and top-edge routes', () => {
  const visits = new Map<number, { first: number; last: number; startX: number; endX: number; startY: number; endY: number }>();
  let quiet = 0, samples = 0;
  for (let time = 0; time <= 3600; time += .5) {
    const drones = nightSkyFrame(time, 41).drones;
    samples++;
    if (!drones.length) quiet++;
    for (const drone of drones) {
      const visit = visits.get(drone.id);
      if (visit) { visit.last = time; visit.endX = drone.x; visit.endY = drone.y; }
      else visits.set(drone.id, { first: time, last: time, startX: drone.x, endX: drone.x, startY: drone.y, endY: drone.y });
    }
  }
  const flights = [...visits.values()];
  assert.ok(flights.length >= 54 && flights.length <= 60, 'about one flyby per minute, rather than every twelve seconds');
  assert.ok(quiet / samples > .5, 'most of the hour is free of aircraft');
  const starts = new Set<number>();
  for (let index = 1; index < flights.length; index++) {
    const before = flights[index - 1]!, flight = flights[index]!;
    assert.ok(flight.first - before.last >= 10, 'each completed flight is followed by a real quiet interval');
    if (index > 1) {
      const interval = flight.first - before.first;
      assert.ok(interval >= 39.5 && interval <= 88.5);
      starts.add(interval);
    }
  }
  assert.ok(starts.size > 20, 'waiting times must not settle into a short repeating cadence');
  assert.ok(flights.some(flight => (flight.startX < 0 && flight.endX > 1506) || (flight.startX > 1506 && flight.endX < 0)), 'side-to-side flights remain available');
  assert.ok(flights.some(flight => (flight.startX < 0 && flight.endX < 0) || (flight.startX > 1506 && flight.endX > 1506)), 'some patrols return to their entry side');
  assert.ok(flights.some(flight => flight.startY < 0 || flight.endY < 0), 'some flights use the top edge instead of the same two side entries');
});

test('large elapsed times retain finite bounded frame size without replaying prior flights', () => {
  for (const seconds of [1e3, 1e5, 1e7, 1e9]) {
    const frame = nightSkyFrame(seconds, 0xffffffff);
    assert.equal(frame.stars.length, 55);
    assert.ok(frame.drones.length <= 1);
    for (const element of [...frame.stars, ...frame.drones]) {
      for (const value of Object.values(element)) assert.ok(Number.isFinite(value));
    }
  }
});
