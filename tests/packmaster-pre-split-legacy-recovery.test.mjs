import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const registryApi = require('../packmaster-marketplace-registry.js');
const identityApi = require('../packmaster-registry-identity.js');
const matcherApi = require('../packmaster-registry-matcher.js');

function makeCatalog(productsList = [], localProducts = []) {
  let store = registryApi.createEmptyStore();
  if (productsList.length > 0) {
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
    store = registryApi.replacePlatformRegistry(store, {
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
  }
  const index = identityApi.buildIndex(store, registryApi);
  index.SHOPEE.localProducts = localProducts;
  return index;
}

test('recovers pre-split Shopee localProduct (2ห่อแถม1 ออริจินอล -> ถุงมือ 3ห่อ) even without legacyRowText', () => {
  const index = makeCatalog([], [{
    id: 'local-glove-3',
    platform: 'SHOPEE',
    productText: 'HOYA Wash Gloves 2ห่อแถม1 ออริจินอล ถุงมือเช็ดตัวแบบเปียก',
    variantText: '',
    sellerSku: '',
    shortName: 'ถุงมือ 3ห่อ'
  }]);

  const separatedPdf = {
    text: 'HOYA Wash Gloves ถุงมือเช็ดตัวแบบเปียก 2ห่อแถม1 ออริจินอล',
    catalogPair: ['HOYA Wash Gloves ถุงมือเช็ดตัวแบบเปียก', '2ห่อแถม1 ออริจินอล']
  };

  const result = matcherApi.match(index, 'SHOPEE', separatedPdf, matcherApi.newAssignments(), identityApi);
  assert.equal(result.status, 'matched');
  assert.equal(result.legacyRowMatch, true);
  assert.equal(result.rule?.shortName, 'ถุงมือ 3ห่อ');
});

test('recovers pre-split Shopee manualSkuAlias (2ห่อแถม1 ออริจินอล -> ถุงมือ 3ห่อ) even without legacyRowText', () => {
  const index = makeCatalog([{
    productId: 'p-glove',
    productName: 'HOYA Wash Gloves ถุงมือเช็ดตัว',
    variants: [{ modelId: 'm-g3', variantName: '2ห่อแถม1 ออริจินอล', sellerSku: 'WG-3-ORI' }]
  }]);
  const assignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [{
      platform: 'SHOPEE',
      identityType: 'seller_sku',
      sellerSku: 'WG-3-ORI',
      productId: 'p-glove',
      modelId: 'm-g3',
      variantName: '2ห่อแถม1 ออริจินอล',
      shortName: 'ถุงมือ 3ห่อ',
      manualSkuRegistryProductName: 'HOYA Wash Gloves ถุงมือเช็ดตัว',
      manualSkuAliases: [{
        sellerSku: '',
        productText: '2ห่อแถม1 ออริจินอล HOYA Wash Gloves ถุงมือเช็ดตัว',
        variantText: ''
      }]
    }]
  });

  const separatedPdf = {
    text: 'HOYA Wash Gloves ถุงมือเช็ดตัวสำหรับผู้ใหญ่ 2ห่อแถม1 ออริจินอล',
    catalogPair: ['HOYA Wash Gloves ถุงมือเช็ดตัวสำหรับผู้ใหญ่', '2ห่อแถม1 ออริจินอล']
  };
  const assignmentsWithLongTitle = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [{
      platform: 'SHOPEE',
      identityType: 'seller_sku',
      sellerSku: 'WG-3-ORI',
      productId: 'p-glove',
      modelId: 'm-g3',
      variantName: '2ห่อแถม1 ออริจินอล',
      shortName: 'ถุงมือ 3ห่อ',
      manualSkuRegistryProductName: 'HOYA Wash Gloves ถุงมือเช็ดตัว',
      manualSkuAliases: [{
        sellerSku: '',
        productText: '2ห่อแถม1 ออริจินอล HOYA Wash Gloves ถุงมือเช็ดตัวสำหรับผู้ใหญ่',
        variantText: ''
      }]
    }]
  });

  const result = matcherApi.match(index, 'SHOPEE', separatedPdf, assignmentsWithLongTitle, identityApi);
  assert.equal(result.status, 'matched');
  assert.equal(result.legacyRowMatch, true);
  assert.equal(result.rule?.shortName, 'ถุงมือ 3ห่อ');
});

test('does NOT match unrelated text with different row content', () => {
  const index = makeCatalog([], [{
    id: 'local-glove-3',
    platform: 'SHOPEE',
    productText: 'HOYA Wash Gloves 2ห่อแถม1 ออริจินอล',
    variantText: '',
    sellerSku: '',
    shortName: 'ถุงมือ 3ห่อ'
  }]);

  const otherPdf = {
    text: 'HOYA Wash Gloves 1 ห่อ White Musk',
    catalogPair: ['HOYA Wash Gloves', '1 ห่อ White Musk']
  };
  assert.notEqual(matcherApi.match(index, 'SHOPEE', otherPdf, matcherApi.newAssignments(), identityApi).status, 'matched');
});

test('variant overrides title (1 ลิตร vs 5L) while still blocking mismatched variant specs and wrong bindings (สีชมพู 10 ห่อ between เด้งชม10 and เด้งม่วง10)', () => {
  const volIndex = makeCatalog([], [{
    id: 'local-alc',
    platform: 'SHOPEE',
    productText: 'แอลกอฮอล์ ALC 95% 5L ขนาด 1 ลิตร',
    variantText: '',
    sellerSku: '',
    shortName: 'ALC 95% 5L'
  }]);
  const volMatched = matcherApi.match(volIndex, 'SHOPEE', {
    text: 'แอลกอฮอล์ ขนาด 1 ลิตร ALC 95% 5L',
    catalogPair: ['แอลกอฮอล์ ขนาด 1 ลิตร', 'ALC 95% 5L']
  }, matcherApi.newAssignments(), identityApi);
  assert.equal(volMatched.status, 'matched');
  assert.equal(volMatched.rule.shortName, 'ALC 95% 5L');

  const wrongVolIndex = makeCatalog([], [{
    id: 'local-alc-wrong',
    platform: 'SHOPEE',
    productText: 'แอลกอฮอล์ ALC 95% 5L ขนาด 1 ลิตร',
    variantText: '',
    sellerSku: '',
    shortName: 'ALC 95% 1L'
  }]);
  const volRes = matcherApi.match(wrongVolIndex, 'SHOPEE', {
    text: 'แอลกอฮอล์ ขนาด 1 ลิตร ALC 95% 5L',
    catalogPair: ['แอลกอฮอล์ ขนาด 1 ลิตร', 'ALC 95% 5L']
  }, matcherApi.newAssignments(), identityApi);
  assert.equal(volRes.status, 'ambiguous');
  assert.equal(volRes.reason, 'label_name_conflict');
  assert.match(volRes.conflictDetail.summary, /5L|5\s*ลิตร/);
  assert.match(volRes.conflictDetail.summary, /1L|1\s*ลิตร/);

  const conflictIndex = makeCatalog([{
    productId: 'p-purple10',
    productName: 'HOYA Baby Wipes ม่วง',
    variants: [{ modelId: 'm-purple10', variantName: 'สีม่วง 10 ห่อ', sellerSku: 'HOYA-P10' }]
  }], [{
    id: 'local-pink10',
    platform: 'SHOPEE',
    productText: 'HOYA Baby Wipes ทิชชู่เปียก',
    variantText: 'สีชมพู 10 ห่อ',
    sellerSku: '',
    shortName: 'เด้งชม10'
  }]);
  const assignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [{
      platform: 'SHOPEE',
      identityType: 'seller_sku',
      sellerSku: 'HOYA-P10',
      productId: 'p-purple10',
      modelId: 'm-purple10',
      variantName: 'สีม่วง 10 ห่อ',
      shortName: 'เด้งม่วง10',
      manualSkuRegistryProductName: 'HOYA Baby Wipes ม่วง',
      manualSkuAliases: [{ sellerSku: '', productText: 'สีชมพู 10 ห่อ HOYA Baby Wipes ทิชชู่เปียก', variantText: '' }]
    }]
  });
  const conflictRes = matcherApi.match(conflictIndex, 'SHOPEE', {
    text: 'HOYA Baby Wipes ทิชชู่เปียก สีชมพู 10 ห่อ',
    catalogPair: ['HOYA Baby Wipes ทิชชู่เปียก', 'สีชมพู 10 ห่อ']
  }, assignments, identityApi);
  assert.equal(conflictRes.status, 'ambiguous');
  assert.equal(conflictRes.reason, 'legacy_name_conflict');
  assert.match(conflictRes.conflictDetail.summary, /เด้งชม10/);
  assert.match(conflictRes.conflictDetail.summary, /เด้งม่วง10/);
});

test('pre-split Shopee manualSkuAlias still returns ambiguous (registry_identity_changed) if registry title changed', () => {
  const renamedIndex = makeCatalog([{
    productId: 'p-glove',
    productName: 'HOYA Wash Gloves ชื่อใหม่ที่เปลี่ยนแล้ว',
    variants: [{ modelId: 'm-g3', variantName: '2ห่อแถม1 ออริจินอล', sellerSku: 'WG-3-ORI' }]
  }]);
  const assignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [{
      platform: 'SHOPEE',
      identityType: 'seller_sku',
      sellerSku: 'WG-3-ORI',
      productId: 'p-glove',
      modelId: 'm-g3',
      variantName: '2ห่อแถม1 ออริจินอล',
      shortName: 'ถุงมือ 3ห่อ',
      manualSkuRegistryProductName: 'HOYA Wash Gloves ชื่อเก่าก่อนเปลี่ยน',
      manualSkuAliases: [{
        sellerSku: '',
        productText: '2ห่อแถม1 ออริจินอล HOYA Wash Gloves ถุงมือเช็ดตัว',
        variantText: ''
      }]
    }]
  });
  const res = matcherApi.match(renamedIndex, 'SHOPEE', {
    text: 'HOYA Wash Gloves ถุงมือเช็ดตัว 2ห่อแถม1 ออริจินอล',
    catalogPair: ['HOYA Wash Gloves ถุงมือเช็ดตัว', '2ห่อแถม1 ออริจินอล']
  }, assignments, identityApi);
  assert.equal(res.status, 'ambiguous');
  assert.equal(res.reason, 'registry_identity_changed');
});
