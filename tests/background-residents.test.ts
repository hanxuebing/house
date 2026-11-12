import test from 'node:test';
import assert from 'node:assert/strict';
import { createResident } from '../src/survival/domain/society';
import { backgroundPartner, backgroundResidentPose } from '../src/survival/domain/background-residents';

test('background routines are deterministic and never alter the resident identity or saved phase', () => {
  const resident = Object.freeze(createResident(1717, 1)), before = JSON.stringify(resident);
  assert.deepEqual(backgroundResidentPose(resident, 70, 0, true), backgroundResidentPose(resident, 70, 0, true));
  assert.equal(JSON.stringify(resident), before);
  for (const seconds of [-1, NaN, Infinity, 0, 1e9]) {
    const pose = backgroundResidentPose(resident, seconds, NaN);
    assert.ok(Number.isFinite(pose.x) && Number.isFinite(pose.y));
    assert.ok(pose.x >= 55 && pose.x <= 900 && pose.y >= 525 && pose.y <= 622);
  }
});

test('daily routines cover walking, work, watch, conversation and rest without synchronizing the entire crowd', () => {
  const residents = Array.from({ length: 8 }, (_, index) => createResident(1717, index + 1));
  const activities = new Set<string>(), states = new Set<string>(), patterns = new Set<string>();
  for (let t = 0; t < 350; t += .5) {
    const poses = residents.map((resident, slot) => backgroundResidentPose(resident, t, slot, true));
    for (const pose of poses) { states.add(pose.state); activities.add(pose.activity); }
    patterns.add(poses.map(pose => pose.state).join(','));
  }
  assert.deepEqual(states, new Set(['idle', 'walk', 'work', 'rest']));
  assert.ok(patterns.size > 30, 'the whole shelter must not repeat the same four-state beat');
  assert.ok([...activities].some(text => /交谈/.test(text)));
  assert.ok([...activities].some(text => /修补/.test(text)));
  assert.ok([...activities].some(text => /整理/.test(text)));
  assert.ok([...activities].some(text => /望着街道/.test(text)));
});

test('walking stays continuous through every transition and paired pauses face each other only with a companion', () => {
  const left = createResident(1717, 1), right = createResident(1717, 2);
  assert.equal(backgroundPartner(0), 1); assert.equal(backgroundPartner(2), 5);
  let conversations = 0;
  for (let t = 0; t < 250; t += .05) {
    const a = backgroundResidentPose(left, t, 0, true), b = backgroundResidentPose(left, t + .01, 0, true);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1.5, 'state changes cannot teleport residents');
    if (/交谈/.test(a.activity)) {
      const companion = backgroundResidentPose(right, t, 1, true);
      assert.match(companion.activity, /交谈/); assert.equal(a.y, companion.y);
      assert.ok(a.x < companion.x); assert.equal(a.flipX, false); assert.equal(companion.flipX, true);
      assert.doesNotMatch(backgroundResidentPose(left, t, 0, false).activity, /交谈/);
      conversations++;
    }
  }
  assert.ok(conversations > 20);
});
