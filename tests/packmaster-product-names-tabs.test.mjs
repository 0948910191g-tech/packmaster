import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const registryApi = require('../packmaster-marketplace-registry.js');
const matcherApi = require('../packmaster-registry-matcher.js');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('ชื่อสินค้า replaces empty ชื่อที่ผูกไว้ tab with editable ตะกร้าที่ตั้งชื่อเอง table', () => {
  assert.match(html, /ตะกร้าที่ตั้งชื่อเอง/, 'tab label must be ตะกร้าที่ตั้งชื่อเอง');
  assert.match(html, /data-pm-custom-baskets-table/, 'custom baskets editable table must exist');
  assert.match(html, /handleUpdateLocalProduct/, 'inline edit save handler must exist');
  assert.match(html, /handleDeleteLocalProduct/, 'delete handler with confirmation must exist');
});

test('ทะเบียน Marketplace displays inline bound aliases, ผูกซ้อน X ตะกร้า warning badge, แยกเป็น 1:1, and ปลดการผูก', () => {
  assert.match(html, /data-pm-row-bound-aliases/, 'inline bound aliases section must exist under product rows');
  assert.match(html, /data-pm-multi-bind-badge/, 'multi-bind warning badge marker must exist');
  assert.match(html, /ผูกซ้อน \{.*\} ตะกร้า/, 'badge must display ผูกซ้อน X ตะกร้า');
  assert.match(html, /data-pm-split-aliases/, 'split 1:1 button must exist');
  assert.match(html, /handleSplitRegistryAliases/, 'split handler must exist');
  assert.match(html, /data-pm-unbind-row-alias/, 'unbind button must exist on row aliases');
  assert.match(html, /handleUnbindRegistryRowAlias/, 'unbind handler must exist');
  assert.match(html, /const rowAliasEntries = \(registryAssignments\?\.entries \|\| \[\]\)\.filter/, 'must collect all alias-bearing entries for the row even when ambiguous or dual-key');
  assert.match(html, /saveStore\(window\.localStorage, prevStore\)/, 'split must roll back localProducts store if saveLocalAssignments throws');
});

test('splitting a legacy multi-alias row preserves every packing name and produces clean 1:1 records', () => {
  const store = registryApi.createEmptyStore();
  const assignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [{
      platform: 'SHOPEE',
      identityType: 'seller_sku',
      sellerSku: 'H10',
      productId: 'p-1',
      modelId: 'm-1',
      variantName: '10 ห่อ',
      shortName: 'Hoya 10 ห่อ',
      manualSkuRegistryProductName: 'HOYA Baby Wipes',
      manualSkuAliases: [
        { sellerSku: '', productText: 'ตะกร้าแรก', variantText: '10 ห่อ' },
        { sellerSku: '', productText: 'ตะกร้าที่สอง', variantText: '10 ห่อ' },
        { sellerSku: '', productText: 'ตะกร้าที่สาม', variantText: '10 ห่อ' }
      ]
    }]
  });
  const key = matcherApi.assignmentKey(assignments.entries[0]);
  const split = matcherApi.splitManualSkuAliasesToLocal(assignments, store, 'SHOPEE', key, idx => `local-sp-${idx}`);
  assert.equal(split.createdCount, 2);
  assert.equal(split.assignments.entries[0].manualSkuAliases.length, 1);
  assert.equal(split.store.localProducts.length, 2);
  assert.ok(split.store.localProducts.every(p => p.shortName === 'Hoya 10 ห่อ'));
  assert.deepEqual(split.store.localProducts.map(p => p.productText), ['ตะกร้าที่สอง', 'ตะกร้าที่สาม']);
});
