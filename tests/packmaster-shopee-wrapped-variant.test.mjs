import test from 'node:test';
import assert from 'node:assert/strict';
import parser from '../packmaster-pdf-parser.js';

test('Shopee preserves distinct variants when both product titles wrap around the variant baseline', () => {
  const cell = (text, x, y) => ({ text, x, y });
  const parsed = parser.parseShopeePositionedItems([
    cell('#', 21, 402), cell('ชื่อสินค้า', 48, 402), cell('ตัวเลือกสินค้า', 362, 402), cell('จำนวน', 527, 402),
    cell('1', 21, 375), cell('SOULSI 60 แผ่น Micellar', 48, 383),
    cell('Cleansing Wipes', 48, 367), cell('…', 331, 367.1),
    cell('Peach (พีช)6กระปุก', 362, 375), cell('1', 527, 375),
    cell('2', 21, 341), cell('้', 54, 351), cell('SOULSI 60 แผ่น Micellar', 48, 349),
    cell('Cleansing Wipes', 48, 333), cell('…', 331, 333.1),
    cell('องุ่นเคียวโฮ 6กระปุก', 362, 341), cell('1', 527, 341)
  ], 2);
  assert.equal(parsed.parserWarning, false);
  assert.deepEqual(parsed.items, [
    { text: 'SOULSI 60 แผ่น Micellar Cleansing Wipes … Peach (พีช)6กระปุก', qty: 1,
      legacyRowText: 'SOULSI 60 แผ่น Micellar Peach (พีช)6กระปุก … Cleansing Wipes',
      catalogPair: ['SOULSI 60 แผ่น Micellar Cleansing Wipes …', 'Peach (พีช)6กระปุก'] },
    { text: 'SOULSI 60 แผ่น Micellar Cleansing Wipes … องุ่นเคียวโฮ 6กระปุก', qty: 1,
      legacyRowText: '้ SOULSI 60 แผ่น Micellar องุ่นเคียวโฮ 6กระปุก … Cleansing Wipes',
      catalogPair: ['SOULSI 60 แผ่น Micellar Cleansing Wipes …', 'องุ่นเคียวโฮ 6กระปุก'] }
  ]);
});
