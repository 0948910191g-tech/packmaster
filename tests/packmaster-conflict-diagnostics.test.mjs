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

test('variant wins over title on both Shopee and TikTok, and matcher attaches conflictDetail when variant conflicts with shortName', () => {
  const shopeeIndex = makeShopeeIndex([], [{
    id: 'local-alc-5l',
    platform: 'SHOPEE',
    productText: 'แอลกอฮอล์ ขนาด 1 ลิตร',
    variantText: 'ALC 95% 5L',
    sellerSku: '',
    shortName: 'ALC 95% 5L =1'
  }]);
  const shopeeMatched = matcherApi.match(shopeeIndex, 'SHOPEE', {
    text: 'แอลกอฮอล์ ขนาด 1 ลิตร ALC 95% 5L',
    catalogPair: ['แอลกอฮอล์ ขนาด 1 ลิตร', 'ALC 95% 5L']
  }, matcherApi.newAssignments(), identityApi);
  assert.equal(shopeeMatched.status, 'matched');
  assert.equal(shopeeMatched.rule.shortName, 'ALC 95% 5L =1');

  const tiktokIdx = identityApi.buildIndex(registryApi.createEmptyStore(), registryApi);
  tiktokIdx.TIKTOK.localProducts = [{
    id: 'tt-local-5l',
    platform: 'TIKTOK',
    productText: 'แอลกอฮอล์ ขนาด 1 ลิตร',
    variantText: 'ALC 95% 5L',
    sellerSku: '',
    shortName: 'ALC 95% 5L =1'
  }];
  const tiktokMatched = matcherApi.match(tiktokIdx, 'TIKTOK', {
    text: 'แอลกอฮอล์ ขนาด 1 ลิตร | ALC 95% 5L'
  }, matcherApi.newAssignments(), identityApi);
  assert.equal(tiktokMatched.status, 'matched');
  assert.equal(tiktokMatched.rule.shortName, 'ALC 95% 5L =1');

  const tiktokMismatchIdx = identityApi.buildIndex(registryApi.createEmptyStore(), registryApi);
  tiktokMismatchIdx.TIKTOK.localProducts = [{
    id: 'tt-local-wrong',
    platform: 'TIKTOK',
    productText: 'แอลกอฮอล์ ขนาด 1 ลิตร',
    variantText: 'ALC 95% 5L',
    sellerSku: '',
    shortName: 'ALC 95% 1L'
  }];
  const tiktokMismatch = matcherApi.match(tiktokMismatchIdx, 'TIKTOK', {
    text: 'แอลกอฮอล์ ขนาด 1 ลิตร | ALC 95% 5L'
  }, matcherApi.newAssignments(), identityApi);
  assert.equal(tiktokMismatch.status, 'ambiguous');
  assert.equal(tiktokMismatch.reason, 'label_name_conflict');

  const mismatchIndex = makeShopeeIndex([], [{
    id: 'local-alc-wrong',
    platform: 'SHOPEE',
    productText: 'แอลกอฮอล์ ขนาด 1 ลิตร',
    variantText: 'ALC 95% 5L',
    sellerSku: '',
    shortName: 'ALC 95% 1L'
  }]);
  const result = matcherApi.match(mismatchIndex, 'SHOPEE', {
    text: 'แอลกอฮอล์ ขนาด 1 ลิตร ALC 95% 5L',
    catalogPair: ['แอลกอฮอล์ ขนาด 1 ลิตร', 'ALC 95% 5L']
  }, matcherApi.newAssignments(), identityApi);

  assert.equal(result.status, 'ambiguous');
  assert.equal(result.reason, 'label_name_conflict');
  assert.ok(result.conflictDetail, 'conflictDetail must be attached');
  assert.match(result.conflictDetail.summary, /5L|5\s*ลิตร/);
  assert.match(result.conflictDetail.summary, /1L|1\s*ลิตร/);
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

test('label_name_conflict preserves localProductId and manual_alias metadata so Review modal can unbind instead of deadlocking', () => {
  const localIndex = makeShopeeIndex([], [{
    id: 'local-alc-5l',
    platform: 'SHOPEE',
    productText: 'ETHYL ALCOHOL 95% v/v FOOD GRADE แอลกอฮอล์เกรด อาหาร 95% v/v ไม่ผสมสารทำให้ขม 1ลิตร',
    variantText: 'ALC 95% 5L',
    sellerSku: '',
    shortName: 'ALC 95% 1L =1'
  }]);
  const alcItem = {
    text: 'ETHYL ALCOHOL 95% v/v FOOD GRADE แอลกอฮอล์เกรด อาหาร 95% v/v ไม่ผสมสารทำให้ขม 1ลิตร ALC 95% 5L',
    catalogPair: ['ETHYL ALCOHOL 95% v/v FOOD GRADE แอลกอฮอล์เกรด อาหาร 95% v/v ไม่ผสมสารทำให้ขม 1ลิตร', 'ALC 95% 5L'],
    qty: 1
  };
  const localRes = matcherApi.match(localIndex, 'SHOPEE', alcItem, matcherApi.newAssignments(), identityApi);
  assert.equal(localRes.status, 'ambiguous');
  assert.equal(localRes.reason, 'label_name_conflict');
  assert.equal(localRes.conflictDetail.candidates[0].localProductId, 'local-alc-5l', 'local_product candidate must keep localProductId');

  const regIndex = makeShopeeIndex([{
    productId: 'p-alc',
    productName: 'ETHYL ALCOHOL 95% 1ลิตร',
    variants: [{ modelId: 'm-5l', variantName: 'ALC 95% 5L', sellerSku: 'ALC-5L' }]
  }]);
  const assignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [{
      platform: 'SHOPEE',
      identityType: 'seller_sku',
      sellerSku: 'ALC-5L',
      productId: 'p-alc',
      modelId: 'm-5l',
      variantName: 'ALC 95% 5L',
      shortName: 'ALC 95% 1L =1',
      manualSkuRegistryProductName: 'ETHYL ALCOHOL 95% 1ลิตร',
      manualSkuAliases: [{
        sellerSku: '',
        productText: alcItem.catalogPair[0],
        variantText: alcItem.catalogPair[1]
      }]
    }]
  });
  const regRes = matcherApi.match(regIndex, 'SHOPEE', alcItem, assignments, identityApi);
  assert.equal(regRes.status, 'ambiguous');
  assert.equal(regRes.reason, 'label_name_conflict');
  assert.ok(regRes.conflictDetail.candidates[0].assignmentKey, 'manual_catalog_alias candidate must keep assignmentKey');
  assert.ok(regRes.conflictDetail.candidates[0].aliasPair, 'manual_catalog_alias candidate must keep aliasPair');
  assert.equal(regRes.conflictDetail.candidates[0].aliasPair.variantText, 'ALC 95% 5L');
});

test('Review modal keeps label_name_conflict actionable, shares binding detection, supports direct assignment unbind, and stays on the unbound item', () => {
  const unbindSlice = html.slice(
    html.indexOf('const handleUnbindReviewBinding ='),
    html.indexOf('const getActiveReviewBindings =')
  );
  assert.doesNotMatch(unbindSlice, /advanceReviewItem\(/, 'unbinding must not close/skip the current item in the review modal');
  assert.match(unbindSlice, /setQuickMapState\(/, 'unbinding must refresh quickMapState on the current item');
  assert.match(unbindSlice, /kind === 'assignment'/, 'unbinding must support removing direct registry assignments');
  assert.match(unbindSlice, /removeAssignment\(/, 'direct assignment unbind must call registryMatcherApi.removeAssignment');
  assert.match(html, /getActiveReviewBindings\(activeOrder, activeItem, activeMatch\)\.length > 0/, 'hasUnbindableBinding must derive from the shared binding list');
  assert.match(html, /activeMatch\?\.reason === 'label_name_conflict'/, 'localSaveDisabledReason must give specific guidance for label_name_conflict');
  assert.doesNotMatch(html, /packmaster-registry-matcher\.js\?v=5429891/, 'matcher cache-bust query must be updated');
});

test('per-attribute variant-first rule handles TikTok Default/partial variants and removeAssignment unbinds direct seller_sku conflicts', () => {
  const defaultIdx = identityApi.buildIndex(registryApi.createEmptyStore(), registryApi);
  defaultIdx.TIKTOK.localProducts = [{
    id: 'tt-default',
    platform: 'TIKTOK',
    productText: 'ALC 1ลิตร',
    variantText: 'Default',
    sellerSku: '',
    shortName: 'ALC 95% 5L =1'
  }];
  const defaultRes = matcherApi.match(defaultIdx, 'TIKTOK', {
    text: 'ALC 1ลิตร | Default'
  }, matcherApi.newAssignments(), identityApi);
  assert.equal(defaultRes.status, 'ambiguous');
  assert.equal(defaultRes.reason, 'label_name_conflict');

  const partialIdx = identityApi.buildIndex(registryApi.createEmptyStore(), registryApi);
  partialIdx.TIKTOK.localProducts = [{
    id: 'tt-partial-wrong',
    platform: 'TIKTOK',
    productText: 'ALC 1ลิตร',
    variantText: 'สีชมพู',
    sellerSku: '',
    shortName: 'ALC 5L สีชมพู'
  }];
  const partialWrong = matcherApi.match(partialIdx, 'TIKTOK', {
    text: 'ALC 1ลิตร | สีชมพู'
  }, matcherApi.newAssignments(), identityApi);
  assert.equal(partialWrong.status, 'ambiguous');
  assert.equal(partialWrong.reason, 'label_name_conflict');

  const spIdx = makeShopeeIndex([{
    productId: 'p-alc',
    productName: 'Alcohol 1L',
    variants: [{ modelId: 'm-5l', variantName: '5L', sellerSku: 'ALC5' }]
  }]);
  const initialAssignments = matcherApi.validateAssignments({
    ...matcherApi.newAssignments(),
    version: 2,
    entries: [{
      platform: 'SHOPEE',
      identityType: 'seller_sku',
      sellerSku: 'ALC5',
      productId: 'p-alc',
      modelId: 'm-5l',
      variantName: '5L',
      shortName: 'ALC 1L'
    }]
  });
  const directConflict = matcherApi.match(spIdx, 'SHOPEE', {
    text: 'Alcohol 1L 5L',
    catalogPair: ['Alcohol 1L', '5L'],
    sellerSku: 'ALC5'
  }, initialAssignments, identityApi);
  assert.equal(directConflict.status, 'ambiguous');
  assert.equal(directConflict.reason, 'label_name_conflict');
  const aKey = directConflict.conflictDetail.candidates[0].assignmentKey;
  assert.ok(aKey, 'direct seller_sku conflict must include assignmentKey');
  const afterRemove = matcherApi.removeAssignment(initialAssignments, 'SHOPEE', aKey);
  assert.equal(afterRemove.entries.length, 0);
  const afterRes = matcherApi.match(spIdx, 'SHOPEE', {
    text: 'Alcohol 1L 5L',
    catalogPair: ['Alcohol 1L', '5L'],
    sellerSku: 'ALC5'
  }, afterRemove, identityApi);
  assert.equal(afterRes.status, 'unmatched');
});

test('saveConfirmedAssignment on Shopee matches immediately even when shortName equals variantName or sellerSku (e.g. 5แถม5)', () => {
  const spIdx = makeShopeeIndex([{
    productId: '50301286439',
    productName: '(5แถม5) HOYA baby ทิชชู่เปียกสูตรมีกลิ่นและไม่มีกลิ่น 80แผ่น/ห่อ สูตรอ่อนโยนผ้านุ่มชุ่มชื้นไม่บาดผิว',
    variants: [{ modelId: '262149777207', variantName: '5แถม5', sellerSku: '5แถม5' }]
  }]);
  const item = {
    text: '(5 แถม 5) HOYA baby ทิชชู่เปียกสูตรมีกลิ่นและไม่มีกลิ่น 80 แผ่น / ห่อ สูตรอ่อนโยนผ้านุ่มชุ่มชื้นไม่บาดผิว 5 แถม 5',
    catalogPair: ['(5 แถม 5) HOYA baby ทิชชู่เปียกสูตรมีกลิ่นและไม่มีกลิ่น 80 แผ่น / ห่อ สูตรอ่อนโยนผ้านุ่มชุ่มชื้นไม่บาดผิว', '5 แถม 5']
  };
  const ev = identityApi.resolve(spIdx, 'SHOPEE', item);
  assert.equal(ev.status, 'found');
  const saved = matcherApi.saveConfirmedAssignment(matcherApi.newAssignments(), spIdx, 'SHOPEE', ev, '5แถม5');
  const reloaded = matcherApi.validateAssignments(JSON.parse(JSON.stringify(saved)));
  const res = matcherApi.match(spIdx, 'SHOPEE', item, reloaded, identityApi);
  assert.equal(res.status, 'matched');
  assert.equal(res.rule.shortName, '5แถม5');
});
