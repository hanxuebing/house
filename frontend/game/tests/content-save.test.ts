import test from 'node:test';
import assert from 'node:assert/strict';
import { createResident, residentAppearance } from '../src/survival/domain/society';
import { loadPublishedContent } from '@district17/survival-engine/startup';

test('resident wording follows the published copy without changing generated save data or custom descriptions', async () => {
  const previous = createResident(42,1);
  const id = `resident.appearance.${previous.category}.${previous.variant}`;
  await loadPublishedContent(async () => ({languages:{},translations:{'zh-Hans':{[id]:'更新后的外貌'}}}));
  try {
    assert.equal(residentAppearance(previous,'zh-Hans'),'更新后的外貌');
    assert.deepEqual(createResident(42,1),previous);
    assert.equal(residentAppearance({...previous,appearance:'旧存档自定义外貌'},'zh-Hans'),'旧存档自定义外貌');
  } finally { await loadPublishedContent(async () => { throw Error('offline'); }); }
});
