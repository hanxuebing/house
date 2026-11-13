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
  assert.equal(answerLinCen(save, 'cup', 1)?.gift, undefined);
  assert.deepEqual(save.linCen, { affinity: 0, answers: { cup: 1 } });
  assert.equal(nextLinCenConversation(save), undefined);
  save.game!.builder!.level = 3;
  assert.equal(nextLinCenConversation(save)?.id, 'hinge');
  answerLinCen(save, 'hinge', 0);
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
  for (const beat of LIN_CEN_CONVERSATIONS) {
    const portrait = readFileSync(new URL(`../public/survival/assets/lin-cen/${beat.portrait}.webp`, import.meta.url));
    assert.equal(portrait.toString('ascii', 8, 12), 'WEBP');
    assert.equal(nextLinCenConversation(save)?.id, beat.id);
    const result = answerLinCen(save, beat.id, beat.preferred);
    assert.ok(result);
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
  assert.equal(hasLinCenEnding({ ...save, linCen: { affinity: 7 } }), false);
  assert.equal(hasLinCenEnding({ ...save, linCen: { affinity: 8 } }), true);
  assert.equal(hasLinCenEnding({ ...save, linCen: undefined }), false);
});
