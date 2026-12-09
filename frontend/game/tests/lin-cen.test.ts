import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { message, type NativeState } from '@district17/survival-engine';
import { answerLinCen, hasLinCenEnding, LIN_CEN_CHOICES, LIN_CEN_CONVERSATIONS, nextLinCenConversation } from '../src/survival/domain/lin-cen';

test('conversations follow native milestones and old saves can catch up without losing progress', () => {
  const save: NativeState = { game: { builder: { level: 0 } }, stores: { wood: 47 } };
  assert.equal(nextLinCenConversation(save), undefined);
  save.game!.builder!.level = 1;
  assert.equal(nextLinCenConversation(save)?.id, 'cup');
  const reply = answerLinCen(save, 'cup', 1);
  assert.equal(reply?.gift, undefined);
  assert.equal(reply?.affinityGained, false);
  assert.deepEqual(save.linCen, { affinity: 0, answers: { cup: 1 }, scoreByAnswers: true });
  assert.equal(nextLinCenConversation(save), undefined);
  save.game!.builder!.level = 3;
  assert.equal(nextLinCenConversation(save)?.id, 'hinge');
  assert.equal(answerLinCen(save, 'hinge', 0)?.affinityGained, true);
  assert.equal(nextLinCenConversation(save), undefined);
  save.game!.builder!.level = 4;
  assert.equal(nextLinCenConversation(save)?.id, 'window');
  assert.equal(answerLinCen(save, 'beacon', 1), undefined);
  assert.deepEqual(save.stores, { wood: 47 });
  const loaded: NativeState = JSON.parse(JSON.stringify(save));
  assert.equal(nextLinCenConversation(loaded)?.id, 'window');
});

test('all 23 conversations have distinct bilingual replies and one settlement per answer', () => {
  const save: NativeState = {
    features: { location: { world: true, spaceShip: true } },
    game: { builder: { level: 4 }, population: 3, buildings: { hut: 1 }, spaceShip: { hull: 1 } },
    stores: { 'fleet beacon': 1 },
  };
  assert.equal(hasLinCenEnding(save), false);
  assert.equal(LIN_CEN_CONVERSATIONS.length, 23);
  assert.equal(new Set(LIN_CEN_CONVERSATIONS.map(beat => beat.id)).size, LIN_CEN_CONVERSATIONS.length);
  let gifts = 0;
  for (const [index, beat] of LIN_CEN_CONVERSATIONS.entries()) {
    const portrait = readFileSync(new URL(`../public/survival/assets/lin-cen/${beat.portrait}.webp`, import.meta.url));
    assert.equal(portrait.toString('ascii', 8, 12), 'WEBP');
    assert.equal(nextLinCenConversation(save)?.id, beat.id);
    const result = answerLinCen(save, beat.id, beat.preferred);
    assert.ok(result);
    assert.equal(result.affinityGained, index < 10, 'a favorable answer at the cap gives no additional affinity');
    if (result.gift) gifts += result.gift.amount;
    assert.equal(answerLinCen(save, beat.id, beat.preferred), undefined);
    for (const locale of ['zh-Hans', 'en'] as const) {
      const opening = message(locale, `linCen.${beat.id}.opening`);
      assert.ok(opening.length > 0);
      for (const line of ['choice', 'reply'] as const) {
        assert.equal(new Set(LIN_CEN_CHOICES.map(choice => message(locale, `linCen.${beat.id}.${line}.${choice}`))).size, 3);
      }
    }
  }
  assert.equal(nextLinCenConversation(save), undefined);
  assert.equal(gifts, 5);
  assert.equal((save.linCen as { affinity: number }).affinity, 10);
  assert.equal(hasLinCenEnding(save), true);
  assert.equal(hasLinCenEnding({ ...save, stores: {} }), false);
  assert.equal(hasLinCenEnding({ ...save, linCen: undefined }), false);
});

test('the ending requires six accumulated affinity and the beacon for both save formats', () => {
  const save: NativeState = {
    features: { location: { world: true, spaceShip: true } },
    game: { builder: { level: 4 }, population: 3, buildings: { hut: 1 }, spaceShip: { hull: 1 } },
    stores: { 'fleet beacon': 1 },
  };
  assert.equal(hasLinCenEnding({ ...save, linCen: { affinity: 6 } }), true);
  assert.equal(hasLinCenEnding({ ...save, linCen: { affinity: 5 } }), false);

  const oldSave = { ...save, linCen: { affinity: 5, answers: { cup: 0 } } };
  assert.equal(nextLinCenConversation(oldSave)?.id, 'hinge');
  const [, hinge] = LIN_CEN_CONVERSATIONS;
  assert.ok(answerLinCen(oldSave, hinge.id, hinge.preferred));
  assert.deepEqual(oldSave.linCen, { affinity: 6, answers: { cup: 0, hinge: 0 }, scoreByAnswers: true });
  assert.equal(hasLinCenEnding(oldSave), true);

  for (const beat of LIN_CEN_CONVERSATIONS.slice(0, 5)) {
    assert.ok(answerLinCen(save, beat.id, beat.preferred));
  }
  assert.equal(hasLinCenEnding(save), false);
  const [wrong, favorable] = LIN_CEN_CONVERSATIONS.slice(5);
  assert.ok(answerLinCen(save, wrong.id, LIN_CEN_CHOICES.find(choice => choice !== wrong.preferred)!));
  assert.equal(hasLinCenEnding(save), false);
  assert.ok(answerLinCen(save, favorable.id, favorable.preferred));
  const loaded: NativeState = JSON.parse(JSON.stringify(save));
  assert.equal(hasLinCenEnding(loaded), true);
  assert.equal(hasLinCenEnding({ ...loaded, stores: {} }), false);
});
