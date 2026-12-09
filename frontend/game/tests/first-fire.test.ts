import test from 'node:test';
import assert from 'node:assert/strict';
import { FirstFireTransition, FIRST_FIRE_SECONDS } from '../src/survival/domain/first-fire';
import { fireField, radialFireLightAt } from '../src/survival/domain/radial-fire';

test('first ignition takes three visible seconds, spreading from the center without lifting distant darkness', () => {
  const transition = new FirstFireTransition();
  assert.equal(transition.update(0, 0, false, true), 1);
  const { centerX, centerY, ambient } = fireField(.75);
  assert.equal(transition.update(1, .1, true, true), 0);
  assert.equal(radialFireLightAt(centerX, centerY, .75, 0, 0), ambient);
  let priorRadius = 1;
  for (let frame = 1; frame <= 30; frame++) {
    const reveal = transition.update(1, .1, true, true);
    const field = fireField(.75, 0, reveal);
    assert.ok(field.radius >= priorRadius);
    assert.equal(radialFireLightAt(centerX + 900, centerY, .75, 0, reveal), ambient);
    if (frame === 10) {
      assert.ok(radialFireLightAt(centerX + 20, centerY, .75, 0, reveal) > ambient);
      assert.equal(radialFireLightAt(centerX + 400, centerY, .75, 0, reveal), ambient);
    }
    if (frame < 30) assert.ok(reveal < 1);
    else assert.equal(reveal, 1);
    priorRadius = field.radius;
  }
  assert.equal(FIRST_FIRE_SECONDS, 3);
  assert.deepEqual(fireField(.75, 0, transition.update(1, .1, true, true)), fireField(.75));
});

test('loaded saves skip the opening, hidden time freezes it, and reduced motion or re-lighting cannot replay it', () => {
  const transition = new FirstFireTransition();
  assert.equal(transition.update(0, .1, true, true), 1, 'an already burning save is immediately readable');
  assert.equal(transition.update(1, 0, true, true), 0, 'a queued first click still starts when textures become ready');
  const partial = transition.update(1, .8, true, true);
  assert.equal(transition.update(1, 0, true, true), partial);
  assert.equal(transition.update(1, 0, true, false), 1);
  assert.equal(transition.update(1, .1, true, true), 1);
  transition.update(1, 0, false, true);
  assert.equal(transition.update(1, .1, true, true), 1, 'later ignition uses the existing fire behavior');
  assert.equal(transition.update(2, 0, true, true), 0, 'a fresh run can play its own first ignition');
  assert.equal(new FirstFireTransition().update(1, 0, true, false), 1);
});
