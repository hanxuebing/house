import test from 'node:test';
import assert from 'node:assert/strict';
import { backgroundResidentHeight } from '../src/survival/domain/resident-depth';
import { backgroundResidentPose } from '../src/survival/domain/background-residents';
import { createResident } from '../src/survival/domain/society';

test('background depth is monotonic and keeps distant adults, elders and children readable', () => {
  for (const category of ['adult-male', 'adult-female', 'elder-male', 'elder-female', 'boy', 'girl'] as const) {
    for (let id = 1; id <= 80; id++) {
      const far = backgroundResidentHeight(category, 493, id), near = backgroundResidentHeight(category, 618, id);
      const child = category === 'boy' || category === 'girl';
      assert.ok(far >= (child ? 43 : 60)); assert.ok(near <= (child ? 64 : 94));
      assert.ok(near > far * 1.35);
      let previous = far;
      for (let y = 494; y <= 618; y++) {
        const height = backgroundResidentHeight(category, y, id);
        assert.ok(height >= previous); assert.ok(height - previous < .4, 'crossing a depth line cannot make a figure jump in scale'); previous = height;
      }
    }
  }
});

test('animation phases keep a continuous depth size and do not change saved residents', () => {
  const resident = Object.freeze(createResident(1717, 1)), before = JSON.stringify(resident);
  let transitions = 0;
  for (let t = 0; t < 180; t += .02) {
    const a = backgroundResidentPose(resident, t, 0, true), b = backgroundResidentPose(resident, t + .01, 0, true);
    const ay = 493 + Math.max(0, Math.min(1, (a.y - 525) / 97)) * 125;
    const by = 493 + Math.max(0, Math.min(1, (b.y - 525) / 97)) * 125;
    assert.ok(Math.abs(backgroundResidentHeight(resident.category, ay, resident.id) - backgroundResidentHeight(resident.category, by, resident.id)) < .1);
    if (a.state !== b.state) transitions++;
  }
  assert.ok(transitions > 3); assert.equal(JSON.stringify(resident), before);
  assert.equal(backgroundResidentHeight('adult-male', -100), backgroundResidentHeight('adult-male', 493));
  assert.equal(backgroundResidentHeight('adult-male', 5000), backgroundResidentHeight('adult-male', 618));
  assert.equal(backgroundResidentHeight('adult-male', NaN), backgroundResidentHeight('adult-male', 493));
});
