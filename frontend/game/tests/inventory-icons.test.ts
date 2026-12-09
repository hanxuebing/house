import test from 'node:test';
import assert from 'node:assert/strict';
import { inventoryIconPath } from '../src/survival/inventory-icons';
import { itemHelpDescriptions } from '../src/survival/hints/item-help';

test('every known inventory and building item has its own SVG drawing', () => {
  const keys = [...new Set(['wood', 'fur', 'meat', 'cured meat', 'bait', 'leather', 'cloth', 'coal', 'sulphur', 'charm', 'water',
    'iron mine', 'coal mine', 'sulphur mine', ...Object.keys(itemHelpDescriptions)])];
  const drawings = keys.map(inventoryIconPath);
  assert.equal(new Set(drawings).size, keys.length);
  for (const drawing of drawings) assert.ok(!drawing.startsWith('M1 1h22'), 'known items use hand drawn icons');
  assert.notEqual(inventoryIconPath('bait'), inventoryIconPath('trap'));
});
