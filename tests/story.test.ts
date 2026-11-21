import test from 'node:test';
import assert from 'node:assert/strict';
import { storyArchive, storyChapter } from '../src/survival/domain/story';
import { term, type NativeState } from '@district17/survival-engine';

test('stories reveal only the reached phase, using existing progress without changing the save', () => {
  const state: NativeState = { game: { fire: { value: 0 }, builder: { level: -1 } }, stores: {} };
  assert.equal(storyChapter(state, 'room').id, 'shelter');
  state.game!.builder!.level = 0;
  assert.equal(storyChapter(state, 'room').id, 'shelter', 'firelight precedes the stranger’s arrival');
  state.game!.builder!.level = 1;
  assert.equal(storyChapter(state, 'room').id, 'company');
  state.game!.buildings = { hut: 1 };
  assert.equal(storyChapter(state, 'outside').id, 'settlement');
  state.stores!.compass = 1;
  assert.equal(storyChapter(state, 'path').id, 'roads');
  state.features = { location: { world: true, spaceShip: true } };
  assert.equal(storyChapter(state, 'ship').id, 'departure');
  const saved = JSON.stringify(state);
  assert.equal(storyChapter(state, 'space').id, 'flight');
  assert.equal(JSON.stringify(state), saved);
  assert.equal(storyChapter({}, 'room').id, 'shelter', 'fresh/replaced saves must not inherit another run’s story');
});

test('an extinguished fire or spent compass does not rewind an already reached story phase', () => {
  assert.equal(storyChapter({ game: { builder: { level: 4 }, fire: { value: 0 } } }, 'room').id, 'company');
  assert.equal(storyChapter({ stores: { compass: 0 }, features: { location: { world: true } } }, 'room').id, 'roads');
});

test('opening story previews lead with the navigator goal and pass it to the exploration chapter after acquisition', () => {
  for (const locale of ['zh-Hans', 'en'] as const) {
    const compass = term('item.compass', locale);
    const state: NativeState = { game: { builder: { level: -1 } }, stores: {} };
    for (const level of [-1, 1, 4]) {
      state.game!.builder!.level = level;
      const chapter = storyChapter(state, 'room', locale);
      const position = chapter.summary.indexOf(compass);
      assert.ok(position >= 0 && position <= 20, 'the goal fits in the visible start of the preview');
    }
    assert.ok(storyArchive(locale).chapters.shelter.paragraphs.some(paragraph => paragraph.includes(compass)));
    state.game!.buildings = { hut: 1 };
    const settlement = storyChapter(state, 'outside', locale);
    const tradingPost = term('building.trading post', locale);
    assert.ok(settlement.summary.indexOf(compass) >= 0 && settlement.summary.indexOf(compass) <= 20);
    assert.ok(settlement.paragraphs.some(paragraph => paragraph.includes(tradingPost) && paragraph.includes(compass)));
    state.stores!.compass = 1;
    assert.equal(storyChapter(state, 'path', locale).id, 'roads');
  }
});

test('the woman cannot describe her trade before native recovery and reading never advances her state', () => {
  const state: NativeState = { game: { builder: { level: 1 } } };
  for (const level of [1, 2, 3]) {
    state.game!.builder!.level = level;
    const before = JSON.stringify(state);
    const chapter = storyChapter(state, 'room');
    assert.equal(chapter.id, 'company');
    assert.match(chapter.paragraphs.join(''), /扳手/);
    assert.doesNotMatch(chapter.paragraphs.join(''), /站稳|换一个能过夜的位置|林岑/);
    assert.equal(JSON.stringify(state), before);
  }
  state.game!.builder!.level = 4;
  const before = JSON.stringify(state);
  assert.match(storyChapter(state, 'room').paragraphs.join(''), /站稳/);
  assert.equal(JSON.stringify(state), before);
});

test('English story keeps the existing chapter IDs, save and character reveal', () => {
  const state: NativeState = { game: { builder: { level: 1 } } };
  const saved = JSON.stringify(state);
  const arrival = storyChapter(state, 'room', 'en');
  assert.equal(arrival.id, 'company');
  assert.equal(arrival.beat, 'company-arrival');
  assert.match(arrival.paragraphs.join(' '), /little wrench/);
  assert.doesNotMatch(arrival.paragraphs.join(' '), /Lin Cen|could stand steadily/);
  assert.equal(JSON.stringify(state), saved);

  state.game!.builder!.level = 4;
  const recovered = storyChapter(state, 'room', 'en');
  assert.equal(recovered.id, 'company');
  assert.match(recovered.paragraphs.join(' '), /could stand steadily/);
  assert.doesNotMatch(recovered.paragraphs.join(' '), /Lin Cen/);
  state.game!.buildings = { hut: 1 };
  assert.match(storyChapter(state, 'outside', 'en').paragraphs.join(' '), /her name was Lin Cen/);

  const archive = storyArchive('en');
  assert.deepEqual(Object.keys(archive.chapters), Object.keys(storyArchive().chapters));
  assert.match(archive.openingLog.join(' '), /Gao\+Yuan Station, Line 12/);
  const text = [archive.prologue, ...Object.values(archive.chapters)]
    .flatMap(chapter => [chapter.title, chapter.summary, ...chapter.paragraphs])
    .join(' ');
  assert.doesNotMatch(text, /\p{Script=Han}|\{term:/u);
});
