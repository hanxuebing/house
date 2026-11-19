import assert from 'node:assert/strict';
import test from 'node:test';
import { recordGameEntry } from '../src/game/player-entry';
import { gameApi } from '../src/game/api';

test('a successful continue sends only entry mode and locale, and privacy signals suppress it', async t => {
  const send = t.mock.method(gameApi, 'post', async () => { throw Error('offline'); });
  await recordGameEntry(false, 'fr', {});
  assert.deepEqual(send.mock.calls[0].arguments, ['player-entry',{mode:'continue',locale:'fr'},{timeout:2500}]);
  await recordGameEntry(true, 'en', {doNotTrack:'1'});
  await recordGameEntry(true, 'en', {globalPrivacyControl:true});
  assert.equal(send.mock.callCount(),1);
});
