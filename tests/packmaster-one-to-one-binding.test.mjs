import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const registryApi = require('../packmaster-marketplace-registry.js');
const identityApi = require('../packmaster-registry-identity.js');
const matcherApi = require('../packmaster-registry-matcher.js');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function makeCatalog(productsList) {
  const products = productsList.map(row => ({
    platform: 'SHOPEE',
    itemId: row.productId,
    productId: row.productId,
    title: row.productName,
    productName: row.productName,
    sellerSku: row.sellerSku || null,
    variants: (row.variants || []).map(v => ({
      modelId: v.modelId || null,
      variantName: v.variantName || null,
      sellerSku: v.sellerSku || null
    }))
  }));
  const skuRows = products.flatMap(p => p.variants.map(v => ({
    platform: 'SHOPEE',
    itemId: p.itemId,
    productId: p.productId,
    title: p.title,
    productName: p.productName,
    modelId: v.modelId,
    variantName: v.variantName,
    sellerSku: v.sellerSku,
    sellerSkuStatus: v.sellerSku ? 'present' : 'not_displayed',
    sourceRowType: 'variant'
  })));
  const missing = skuRows.filter(r => !r.sellerSku).length;
  const store = registryApi.replacePlatformRegistry(registryApi.createEmptyStore(), {
    schemaVersion: 1,
    registryType: 'marketplace_product_sku_source_registry',
    platform: 'SHOPEE',
    source: { shop: 'test', captureDate: '2026-12-22' },
    products,
    skuRows,
    productsWithoutAnySellerSku: products.filter(p => !skuRows.some(r => r.itemId === p.itemId && r.sellerSku)).map(p => ({ itemId: p.itemId })),
    pages: [{ products: products.length }],
    summary: {
      listedProductCount: products.length,
      uniqueProductIdCount: products.length,
      skuModelRowCount: skuRows.length,
      sellerSkuPresentRowCount: skuRows.length - missing,
      sellerSkuMissingInRowsCount: missing,
      productsWithoutAnySellerSkuCount: products.filter(p => !skuRows.some(r => r.itemId === p.itemId && r.sellerSku)).length
    }
  });
  return { store, index: identityApi.buildIndex(store, registryApi) };
}

test('upsertManualSkuAlias refuses binding a second basket onto an already-bound row unless replaceExistingAlias is true', () => {
  const { index } = makeCatalog([{
    productId: 'p-hoya5',
    productName: 'อุอิอุอิ HOYA ทิชชู่เปียก',
    variants: [{ modelId: 'm-5', variantName: '5 ห่อ', sellerSku: null }]
  }]);
  const target = { platform: 'SHOPEE', productId: 'p-hoya5', itemId: 'p-hoya5', productName: 'อุอิอุอิ HOYA ทิชชู่เปียก', modelId: 'm-5', variantName: '5 ห่อ' };
  const firstPdf = { text: 'อุอิอุอิ HOYA ทิชชู่เปียก 5 ห่อ', catalogPair: ['อุอิอุอิ HOYA ทิชชู่เปียก', '5 ห่อ'] };
  const secondPdf = { text: 'อุอิอ่า HOYA ทิชชู่เปียก 5 ห่อ', catalogPair: ['อุอิอ่า HOYA ทิชชู่เปียก', '5 ห่อ'] };

  const first = matcherApi.upsertManualSkuAlias(matcherApi.newAssignments(), index, 'SHOPEE', firstPdf, target, 'Hoya 5 ห่อ', identityApi);
  assert.equal(first.entries[0].manualSkuAliases.length, 1);

  assert.throws(
    () => matcherApi.upsertManualSkuAlias(first, index, 'SHOPEE', secondPdf, target, 'Hoya 5 ห่อ', identityApi),
    err => err.code === 'registry_alias_already_bound'
  );

  const replaced = matcherApi.upsertManualSkuAlias(first, index, 'SHOPEE', secondPdf, target, 'Hoya 5 ห่อ', identityApi, { replaceExistingAlias: true });
  assert.equal(replaced.entries[0].manualSkuAliases.length, 1);
  assert.equal(replaced.entries[0].manualSkuAliases[0].productText, 'อุอิอ่า HOYA ทิชชู่เปียก');
  assert.equal(matcherApi.match(index, 'SHOPEE', secondPdf, replaced, identityApi).rule?.shortName, 'Hoya 5 ห่อ');
});

test('independent 1:1 local entry lets อุอิอ่า share Hoya 5 ห่อ without breaking อุอิอุอิ (full or truncated ...)', () => {
  const { store } = makeCatalog([{
    productId: 'p-hoya5',
    productName: 'อุอิอุอิ HOYA ทิชชู่เปียก สำหรับเด็กอ่อนและผิวแพ้ง่าย',
    variants: [{ modelId: 'm-5', variantName: '5 ห่อ', sellerSku: null }]
  }]);
  const assignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    entries: [{
      platform: 'SHOPEE',
      identityType: 'catalog_row',
      sellerSku: null,
      productId: 'p-hoya5',
      modelId: 'm-5',
      variantName: '5 ห่อ',
      shortName: 'Hoya 5 ห่อ'
    }]
  });

  const updatedStore = registryApi.addLocalProduct(store, {
    id: 'local-uiah-5',
    platform: 'SHOPEE',
    productText: 'อุอิอ่า HOYA ทิชชู่เปียก',
    variantText: '5 ห่อ',
    sellerSku: '',
    shortName: 'Hoya 5 ห่อ'
  });
  const index = identityApi.buildIndex(updatedStore, registryApi);

  const newBasket = { text: 'อุอิอ่า HOYA ทิชชู่เปียก 5 ห่อ', catalogPair: ['อุอิอ่า HOYA ทิชชู่เปียก', '5 ห่อ'] };
  const oldFull = { text: 'อุอิอุอิ HOYA ทิชชู่เปียก สำหรับเด็กอ่อนและผิวแพ้ง่าย 5 ห่อ', catalogPair: ['อุอิอุอิ HOYA ทิชชู่เปียก สำหรับเด็กอ่อนและผิวแพ้ง่าย', '5 ห่อ'] };
  const oldTruncated = { text: 'อุอิอุอิ HOYA ทิชชู่เปียก สำหรับ... 5 ห่อ', catalogPair: ['อุอิอุอิ HOYA ทิชชู่เปียก สำหรับ...', '5 ห่อ'] };

  assert.equal(matcherApi.match(index, 'SHOPEE', newBasket, assignments, identityApi).rule?.shortName, 'Hoya 5 ห่อ');
  assert.equal(matcherApi.match(index, 'SHOPEE', oldFull, assignments, identityApi).rule?.shortName, 'Hoya 5 ห่อ');
  assert.equal(matcherApi.match(index, 'SHOPEE', oldTruncated, assignments, identityApi).rule?.shortName, 'Hoya 5 ห่อ');
});

test('removeManualSkuAlias, updateLocalProduct, deleteLocalProduct, and splitManualSkuAliasesToLocal work cleanly', () => {
  assert.equal(typeof matcherApi.removeManualSkuAlias, 'function');
  assert.equal(typeof matcherApi.splitManualSkuAliasesToLocal, 'function');
  assert.equal(typeof registryApi.updateLocalProduct, 'function');
  assert.equal(typeof registryApi.deleteLocalProduct, 'function');

  const { store } = makeCatalog([{
    productId: 'p-1',
    productName: 'HOYA Baby Wipes',
    variants: [{ modelId: 'm-1', variantName: '10 ห่อ', sellerSku: 'H10' }]
  }]);
  const legacyAssignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [{
      platform: 'SHOPEE',
      identityType: 'seller_sku',
      sellerSku: 'H10',
      productId: 'p-1',
      modelId: 'm-1',
      variantName: '10 ห่อ',
      shortName: 'เด้งม่วง10',
      manualSkuRegistryProductName: 'HOYA Baby Wipes',
      manualSkuAliases: [
        { sellerSku: '', productText: 'A', variantText: '10 ห่อ' },
        { sellerSku: '', productText: 'B', variantText: '10 ห่อ' }
      ]
    }]
  });

  const entryKey = matcherApi.assignmentKey(legacyAssignments.entries[0]);
  const removed = matcherApi.removeManualSkuAlias(legacyAssignments, 'SHOPEE', entryKey, { sellerSku: '', productText: 'B', variantText: '10 ห่อ' });
  assert.equal(removed.entries[0].manualSkuAliases.length, 1);
  const removedAll = matcherApi.removeManualSkuAlias(removed, 'SHOPEE', entryKey, { sellerSku: '', productText: 'A', variantText: '10 ห่อ' });
  assert.equal(removedAll.entries[0].manualSkuAliases, undefined);
  assert.equal(removedAll.entries[0].manualSkuRegistryProductName, undefined);

  const split = matcherApi.splitManualSkuAliasesToLocal(legacyAssignments, store, 'SHOPEE', entryKey, () => 'local-split-1');
  assert.equal(split.assignments.entries[0].manualSkuAliases.length, 1);
  assert.equal(split.store.localProducts.length, 1);
  assert.equal(split.store.localProducts[0].productText, 'B');
  assert.equal(split.store.localProducts[0].shortName, 'เด้งม่วง10');

  const edited = registryApi.updateLocalProduct(split.store, 'local-split-1', 'Hoya 10 ห่อ');
  assert.equal(edited.localProducts[0].shortName, 'Hoya 10 ห่อ');
  const deleted = registryApi.deleteLocalProduct(edited, 'local-split-1');
  assert.equal(deleted.localProducts.length, 0);
});

test('Review modal prioritizes independent 1:1 local save and exposes active bindings with unbind controls', () => {
  assert.match(html, /data-pm-review-active-bindings/, 'Review modal must display active bindings affecting the order');
  assert.match(html, /data-pm-save-local-primary/, 'Review modal must make independent 1:1 save the primary action');
  assert.match(html, /data-pm-unbind-binding/, 'Review modal must expose unbind/delete buttons on active bindings');
  assert.match(html, /registry_alias_already_bound/, 'Review save flow must handle 1:1 block and offer Replace');
});

test('B2: splitManualSkuAliasesToLocal reassigns ellipsis-matched Marketplace rows and skips duplicate_seller_sku without creating local_catalog_conflict', () => {
  const { store, index } = makeCatalog([
    {
      productId: 'p-hoya-a',
      productName: 'HOYA Baby Wipes สูตรอ่อนโยน สำหรับเด็กแรกเกิดและผิวแพ้ง่าย',
      variants: [{ modelId: 'm-a', variantName: '6 ห่อ', sellerSku: 'DUP-SKU' }]
    },
    {
      productId: 'p-hoya-b',
      productName: 'HOYA Baby Wipes สูตรพรีเมียม',
      variants: [{ modelId: 'm-b', variantName: '6 ห่อ', sellerSku: 'DUP-SKU' }]
    },
    {
      productId: 'p-haku-box',
      productName: 'HAKU Baby Wipes ยกลัง 12 ห่อ สูตรน้ำบริสุทธิ์อ่อนโยน',
      variants: [{ modelId: 'm-box', variantName: '1 ลัง', sellerSku: 'HAKU-BOX' }]
    }
  ]);

  const assignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [{
      platform: 'SHOPEE',
      identityType: 'seller_sku',
      sellerSku: 'HAKU-BOX',
      productId: 'p-haku-box',
      modelId: 'm-box',
      variantName: '1 ลัง',
      shortName: 'ฮากุ 1 ลัง',
      manualSkuRegistryProductName: 'HAKU Baby Wipes ยกลัง 12 ห่อ สูตรน้ำบริสุทธิ์อ่อนโยน',
      manualSkuAliases: [
        { sellerSku: '', productText: 'HAKU ลังเดิม', variantText: '1 ลัง' },
        { sellerSku: 'DUP-SKU', productText: 'HOYA dup', variantText: '6 ห่อ' },
        { sellerSku: '', productText: 'Brand New Basket', variantText: '1 ลัง' }
      ]
    }]
  });

  const key = matcherApi.assignmentKey(assignments.entries[0]);
  const split = matcherApi.splitManualSkuAliasesToLocal(assignments, store, 'SHOPEE', key, {
    index,
    identityApi,
    idFactory: i => `local-b2-${i}`
  });
  assert.equal(split.createdCount, 1, 'only not_found alias becomes a localProduct');
  assert.equal(split.skippedCount, 1, 'duplicate_seller_sku alias is skipped safely');
  assert.equal(split.store.localProducts.length, 1);
  assert.equal(split.store.localProducts[0].productText, 'Brand New Basket');
  assert.equal(split.assignments.entries[0].manualSkuAliases.length, 2, 'kept original + skipped duplicate');
});

test('B3: truncated (...) label of the alias row own original product still matches cleanly', () => {
  const { index } = makeCatalog([{
    productId: 'p-orig',
    productName: 'HOYA Baby Wipes ทิชชู่เปียกสำหรับเด็กอ่อนผิวแพ้ง่าย',
    variants: [{ modelId: 'm-orig', variantName: '5 ห่อ', sellerSku: null }]
  }]);
  const assignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [{
      platform: 'SHOPEE',
      identityType: 'catalog_row',
      sellerSku: null,
      productId: 'p-orig',
      modelId: 'm-orig',
      variantName: '5 ห่อ',
      shortName: 'Hoya 5 ห่อ',
      manualSkuRegistryProductName: 'HOYA Baby Wipes ทิชชู่เปียกสำหรับเด็กอ่อนผิวแพ้ง่าย',
      manualSkuAliases: [{ sellerSku: '', productText: 'อุอิอุอิ 5 ห่อ', variantText: '5 ห่อ' }]
    }]
  });

  const truncatedOwn = {
    text: 'HOYA Baby Wipes ทิชชู่เปียกสำหรับ... 5 ห่อ',
    catalogPair: ['HOYA Baby Wipes ทิชชู่เปียกสำหรับ...', '5 ห่อ']
  };
  const res = matcherApi.match(index, 'SHOPEE', truncatedOwn, assignments, identityApi);
  assert.equal(res.status, 'matched');
  assert.equal(res.rule?.shortName, 'Hoya 5 ห่อ');
});
