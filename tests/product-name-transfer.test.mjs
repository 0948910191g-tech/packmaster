import test from 'node:test';
import assert from 'node:assert/strict';
import names from '../packmaster-local-registry-bootstrap.js';
import registry from '../packmaster-marketplace-registry.js';
import matcher from '../packmaster-registry-matcher.js';
import sku from '../packmaster-sku-matcher.js';

const store = registry.addLocalProduct(registry.createEmptyStore(), {
  id: 'local-1', platform: 'SHOPEE', productText: 'Wipes',
  variantText: 'Pink', sellerSku: '', shortName: 'ชม5'
});
const source = {
  schema: 'packmaster-workspace-backup', version: 1, batchOrders: [{ id: 'private-order' }],
  settings: { marketplaceRegistry: store, registryAssignments: matcher.newAssignments(), thermalMode: true }
};

test('name transfer from workspace carries local products but no batches or workspace preferences', () => {
  const file = names.readNameFile(source, registry, matcher);
  assert.deepEqual(file.registry.localProducts, store.localProducts);
  assert.doesNotMatch(JSON.stringify(file), /private-order|thermalMode/);
  assert.deepEqual(names.readNameFile(JSON.parse(JSON.stringify(file)), registry, matcher), file);
  assert.throws(() => names.readNameFile({...source, settings:{}}, registry, matcher));
  assert.throws(() => names.readNameFile({...file, version:2}, registry, matcher));
});

test('failed assignment write restores the previous catalog without changing unrelated settings', () => {
  const values = new Map([[registry.STORAGE_KEY, 'old'], ['other', 'keep']]);
  const storage = {
    getItem: k => values.get(k),
    setItem(k,v) {
      if (k === matcher.LOCAL_ASSIGNMENTS_KEY) throw Error('quota');
      values.set(k,v);
    }
  };
  assert.throws(() => names.replaceNames(storage, source, registry, matcher), /quota/);
  assert.deepEqual([...values.values()], ['old','keep']);
});

test('multiply both pieces in a named set with or without a source SKU', () => {
  for (const keyword of ['ใหญ่1แถมเล็ก2', '']) {
    assert.equal(sku.getAggregatedShortName('ชุดใหญ่1เล็ก2', 2, keyword), 'ชุดใหญ่2เล็ก4');
  }
});
