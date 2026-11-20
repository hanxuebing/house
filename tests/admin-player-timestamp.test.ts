import assert from 'node:assert/strict';
import { test } from 'node:test';
import { playerTimestamp } from '../server/admin/web/src/player-timestamp';

test('player timestamps display Beijing time and retain the original UTC instant', () => {
  assert.deepEqual(playerTimestamp('2026-11-20 16:00:00'), {
    dateTime: '2026-11-20T16:00:00Z', label: '2026-11-21 00:00:00',
  });
  assert.equal(playerTimestamp('2026-12-31 23:59:59').label, '2027-01-01 07:59:59');
});
