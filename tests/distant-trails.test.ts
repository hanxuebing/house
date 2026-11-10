import test from 'node:test';
import assert from 'node:assert/strict';
import { skyCeiling } from '../src/survival/domain/skyline';
import { distantTrailFrame } from '../src/survival/domain/distant-trails';

const sightings = (seed: number, duration = 3600) => {
  const visits = new Map<number, { first: number; last: number; burst: boolean }>();
  let visible = 0, samples = 0;
  for (let time = 0; time <= duration; time += .05) {
    const trail = distantTrailFrame(time, seed); samples++;
    if (!trail) continue;
    visible++;
    const prior = visits.get(trail.id);
    if (prior) { prior.last = time; prior.burst ||= !!trail.burst; }
    else visits.set(trail.id, { first: time, last: time, burst: !!trail.burst });
  }
  return { visits: [...visits.values()], occupancy: visible / samples };
};

test('distant trails are deterministic and begin with a quiet sky', () => {
  for (let seconds = 0; seconds < 4; seconds += .25) assert.equal(distantTrailFrame(seconds, 41), null);
  let found = 0;
  for (let seconds = 4; seconds < 20; seconds += .05) {
    const frame = distantTrailFrame(seconds, 41);
    assert.deepEqual(distantTrailFrame(seconds, 41), frame);
    if (frame) { found++; assert.notDeepEqual(distantTrailFrame(seconds, 42), frame); }
  }
  assert.ok(found > 20, 'there is a brief readable trail, rather than a single-frame flash');
});

test('more frequent sightings leave irregular quiet gaps and only occasionally fragment', () => {
  const { visits, occupancy } = sightings(41);
  assert.ok(visits.length >= 119 && visits.length <= 121, 'about two trails per minute');
  assert.ok(visits[0]!.first >= 4 && visits[0]!.first <= 8.05);
  assert.ok(occupancy > .38 && occupancy < .5, 'long crossings still leave the sky quiet most of the time');
  const intervals = new Set<number>();
  for (let index = 0; index < visits.length; index++) {
    const visit = visits[index]!;
    assert.ok(visit.last - visit.first >= 10.9 && visit.last - visit.first <= 15.75);
    if (!index) continue;
    const previous = visits[index - 1]!, gap = visit.first - previous.first;
    assert.ok(gap >= 23.95 && gap <= 36.05);
    assert.ok(visit.first - previous.last >= 8.2, 'trails cannot overlap or arrive as a busy cluster');
    intervals.add(Math.round(gap * 10));
  }
  assert.ok(intervals.size > 20, 'the waiting period does not repeat mechanically');
  const burstRate = visits.filter(visit => visit.burst).length / visits.length;
  assert.ok(burstRate >= .1 && burstRate <= .3, 'most sightings fade out without exploding');
});

test('heads, tails and tiny fragments stay dim, finite and in open sky', () => {
  const directions = new Set<number>(); let burstSamples = 0;
  for (let seconds = 0; seconds <= 3600; seconds += .025) {
    const trail = distantTrailFrame(seconds, 1729);
    if (!trail) continue;
    for (const n of [trail.id, trail.x, trail.y, trail.tailX, trail.tailY, trail.alpha, trail.color]) assert.ok(Number.isFinite(n));
    assert.ok(trail.x >= 20 && trail.x <= 1486 && trail.tailX >= 20 && trail.tailX <= 1486);
    assert.ok(trail.y >= 10 && trail.y < skyCeiling(trail.x)-20 && trail.tailY >= 10 && trail.tailY < skyCeiling(trail.tailX)-20);
    assert.ok(trail.alpha >= 0 && trail.alpha <= .42);
    if (trail.alpha > 0) directions.add(Math.sign(trail.x - trail.tailX));
    if (trail.burst) {
      burstSamples++;
      assert.equal(trail.alpha, 0, 'the long trail has already faded before the local fragmentation');
      assert.ok(trail.burst.alpha >= 0 && trail.burst.alpha < .35);
      assert.ok(trail.burst.fragments.length >= 3 && trail.burst.fragments.length <= 5);
      for (const fragment of trail.burst.fragments) {
        for (const n of Object.values(fragment)) assert.ok(Number.isFinite(n));
        assert.ok(Math.hypot(fragment.x - trail.burst.x, fragment.y - trail.burst.y) < 17);
        assert.ok(fragment.alpha >= 0 && fragment.alpha < .35);
      }
    }
  }
  assert.ok(burstSamples > 0); assert.deepEqual(directions, new Set([-1, 1]));
});

test('invalid and large clocks never replay a backlog or produce invalid coordinates', () => {
  for (const seconds of [-10, Number.NaN, Infinity, -Infinity]) assert.equal(distantTrailFrame(seconds, 41), null);
  assert.deepEqual(distantTrailFrame(Number.MAX_VALUE, 41), distantTrailFrame(1e9, 41));
  assert.deepEqual(distantTrailFrame(1e9, Number.NaN), distantTrailFrame(1e9, 0));
  for (const seconds of [1e3, 1e5, 1e7, 1e9]) {
    const trail = distantTrailFrame(seconds, 41);
    assert.ok(trail === null || Number.isFinite(trail.x));
  }
});


test('depth varies apparent size, brightness, routes and endpoints while every path falls through open sky',()=>{
  const depths=new Set<number>(),regions=new Set<number>(),directions=new Set<number>();
  for(let t=0;t<7200;t+=.25){
    const f=distantTrailFrame(t,41);if(!f)continue;
    depths.add(Math.floor(f.depth*4));regions.add(Math.floor(f.startX/300));directions.add(Math.sign(f.endX-f.startX));
    assert.ok(f.endY>f.startY);
    assert.ok(f.width>=.65&&f.width<=1.35);
    for(let step=0;step<=20;step++){
      const x=f.startX+(f.endX-f.startX)*step/20,y=f.startY+(f.endY-f.startY)*step/20;
      assert.ok(y<skyCeiling(x)-20,'the full path, not just its head, clears the roofs');
    }
  }
  assert.equal(depths.size,4);assert.ok(regions.size>=4);assert.equal(directions.size,2);
});
