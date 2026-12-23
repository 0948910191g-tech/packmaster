import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const registryApi = require('../packmaster-marketplace-registry.js');
const identityApi = require('../packmaster-registry-identity.js');
const matcherApi = require('../packmaster-registry-matcher.js');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function makeShopeeIndex(rows, localProducts = []) {
  let store = registryApi.createEmptyStore();
  if (rows.length > 0) {
    const products = rows.map(row => ({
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
    const skuRows = products.flatMap(p => p.variants.length
      ? p.variants.map(v => ({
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
        }))
      : [{
          platform: 'SHOPEE',
          itemId: p.itemId,
          productId: p.productId,
          title: p.title,
          productName: p.productName,
          modelId: null,
          variantName: null,
          sellerSku: p.sellerSku,
          sellerSkuStatus: p.sellerSku ? 'present' : 'not_displayed',
          sourceRowType: 'product_sku'
        }]);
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

test('formatConflictReason maps all required conflict reasons to plain Thai', () => {
  assert.equal(typeof matcherApi.formatConflictReason, 'function', 'formatConflictReason must be exported');

  assert.match(
    matcherApi.formatConflictReason({
      reason: 'registry_name_conflict_or_stale',
      conflictDetail: { candidates: [{ shortName: 'ALC 95% 1L =1' }, { shortName: 'ALC95% 1L' }] }
    }),
    /ALC 95% 1L =1.*ALC95% 1L/
  );
  assert.match(
    matcherApi.formatConflictReason({
      reason: 'legacy_name_conflict',
      conflictDetail: { candidates: [{ shortName: 'เด้งชม10' }, { shortName: 'เด้งม่วง10' }] }
    }),
    /เด้งชม10.*เด้งม่วง10/
  );
  assert.match(
    matcherApi.formatConflictReason({
      reason: 'label_name_conflict',
      conflictDetail: { summary: 'ข้อความบนป้ายขัดกันเอง: หัวข้อ 1 ลิตร แต่ตัวเลือก 5L' }
    }),
    /1 ลิตร.*5L/
  );
  assert.match(
    matcherApi.formatConflictReason({
      reason: 'duplicate_seller_sku',
      evidence: { candidateCount: 2 }
    }),
    /Seller SKU ซ้ำ 2/
  );
  assert.match(
    matcherApi.formatConflictReason({
      reason: 'duplicate_catalog_text',
      evidence: { candidateCount: 3 }
    }),
    /ซ้ำ 3/
  );
});

test('matcher attaches conflictDetail for registry_name_conflict_or_stale (ALC 95% 1L =1 vs ALC95% 1L)', () => {
  const index = makeShopeeIndex([{
    productId: 'p-alc',
    productName: 'แอลกอฮอล์ ALC 95% 1L',
    variants: [{ modelId: 'm-1', variantName: '1L', sellerSku: 'ALC95-1L' }]
  }]);
  const assignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [
      {
        platform: 'SHOPEE',
        identityType: 'seller_sku',
        sellerSku: 'ALC95-1L',
        productId: 'p-alc',
        modelId: 'm-1',
        variantName: '1L',
        shortName: 'ALC 95% 1L =1'
      },
      {
        platform: 'SHOPEE',
        identityType: 'catalog_row',
        sellerSku: null,
        productId: 'p-alc',
        modelId: 'm-1',
        variantName: '1L',
        shortName: 'ALC95% 1L'
      }
    ]
  });

  const result = matcherApi.match(index, 'SHOPEE', {
    text: 'แอลกอฮอล์ ALC 95% 1L 1L',
    sellerSku: 'ALC95-1L',
    catalogPair: ['แอลกอฮอล์ ALC 95% 1L', '1L']
  }, assignments, identityApi);

  assert.equal(result.status, 'ambiguous');
  assert.equal(result.reason, 'registry_name_conflict_or_stale');
  assert.ok(result.conflictDetail, 'conflictDetail must be attached');
  assert.match(result.conflictDetail.summary, /ALC 95% 1L =1/);
  assert.match(result.conflictDetail.summary, /ALC95% 1L/);
  const names = result.conflictDetail.candidates.map(c => c.shortName);
  assert.ok(names.includes('ALC 95% 1L =1'));
  assert.ok(names.includes('ALC95% 1L'));
});

test('matcher attaches conflictDetail for legacy_name_conflict (เด้งชม10 vs เด้งม่วง10)', () => {
  const legacyText = 'สีชมพู 10 ห่อ HOYA Baby Wipes ทิชชู่เปียก';
  const index = makeShopeeIndex([], [
    {
      id: 'local-pink10',
      platform: 'SHOPEE',
      productText: 'HOYA Baby Wipes ทิชชู่เปียก',
      variantText: 'สีชมพู 10 ห่อ',
      sellerSku: '',
      shortName: 'เด้งชม10'
    },
    {
      id: 'local-legacy-pink10',
      platform: 'SHOPEE',
      productText: legacyText,
      variantText: '',
      sellerSku: '',
      shortName: 'เด้งม่วง10'
    }
  ]);

  const result = matcherApi.match(index, 'SHOPEE', {
    text: 'HOYA Baby Wipes ทิชชู่เปียก สีชมพู 10 ห่อ',
    catalogPair: ['HOYA Baby Wipes ทิชชู่เปียก', 'สีชมพู 10 ห่อ'],
    legacyRowText: legacyText
  }, matcherApi.newAssignments(), identityApi);

  assert.equal(result.status, 'ambiguous');
  assert.equal(result.reason, 'legacy_name_conflict');
  assert.ok(result.conflictDetail, 'conflictDetail must be attached');
  assert.match(result.conflictDetail.summary, /เด้งชม10/);
  assert.match(result.conflictDetail.summary, /เด้งม่วง10/);
  assert.equal(result.conflictDetail.candidates.length, 2);
});

test('matcher attaches conflictDetail for label_name_conflict (1 ลิตร vs 5L)', () => {
  const index = makeShopeeIndex([], [{
    id: 'local-alc-5l',
    platform: 'SHOPEE',
    productText: 'แอลกอฮอล์ ขนาด 1 ลิตร',
    variantText: 'ALC 95% 5L',
    sellerSku: '',
    shortName: 'ALC 95% 5L'
  }]);

  const result = matcherApi.match(index, 'SHOPEE', {
    text: 'แอลกอฮอล์ ขนาด 1 ลิตร ALC 95% 5L',
    catalogPair: ['แอลกอฮอล์ ขนาด 1 ลิตร', 'ALC 95% 5L']
  }, matcherApi.newAssignments(), identityApi);

  assert.equal(result.status, 'ambiguous');
  assert.equal(result.reason, 'label_name_conflict');
  assert.ok(result.conflictDetail, 'conflictDetail must be attached');
  assert.match(result.conflictDetail.summary, /1\s*ลิตร|1L/);
  assert.match(result.conflictDetail.summary, /5L|5\s*ลิตร/);
});

test('Review table, cards, and modal render conflictDetail summary and one-click winner buttons', () => {
  assert.match(html, /conflictDetails/, 'LiveMappedOrders must expose conflictDetails for ambiguous items');
  assert.match(html, /formatConflictReason/, 'index.html must use central formatConflictReason helper');
  assert.match(html, /data-pm-conflict-detail/, 'Review modal must render a structured conflict detail panel');
  assert.match(html, /data-pm-resolve-conflict/, 'Review modal must render one-click buttons to pick the winning name');
});

test('legacy_name_conflict between local_product and registry manual_alias exposes alias metadata and unlinks instead of renaming the registry row', () => {
  const legacyText = 'สีชมพู 10 ห่อ HOYA Baby Wipes ทิชชู่เปียก';
  const index = makeShopeeIndex([{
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
      manualSkuAliases: [{ sellerSku: '', productText: legacyText, variantText: '' }]
    }]
  });

  const result = matcherApi.match(index, 'SHOPEE', {
    text: 'HOYA Baby Wipes ทิชชู่เปียก สีชมพู 10 ห่อ',
    catalogPair: ['HOYA Baby Wipes ทิชชู่เปียก', 'สีชมพู 10 ห่อ'],
    legacyRowText: legacyText
  }, assignments, identityApi);

  assert.equal(result.status, 'ambiguous');
  assert.equal(result.reason, 'legacy_name_conflict');
  assert.equal(result.conflictDetail.candidates.length, 2);
  const localCand = result.conflictDetail.candidates.find(c => c.shortName === 'เด้งชม10');
  const regCand = result.conflictDetail.candidates.find(c => c.shortName === 'เด้งม่วง10');
  assert.equal(localCand.localProductId, 'local-pink10');
  assert.ok(regCand.assignmentKey, 'registry candidate must include assignmentKey');
  assert.ok(regCand.aliasPair, 'registry manual_alias candidate must include aliasPair');
  assert.equal(regCand.aliasPair.productText, legacyText);

  // Guard: handleResolveSkuConflict must remove the conflicting alias via removeManualSkuAlias instead of renaming เด้งม่วง10
  assert.match(html, /const isLegacyConflict = conflictDetail\?\.reason === 'legacy_name_conflict';/);
  assert.match(html, /registryMatcherApi\.removeManualSkuAlias\(/);
});
