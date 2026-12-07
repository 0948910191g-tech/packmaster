import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import exceptions from '../packmaster-exceptions.js';
import { execFileSync } from 'node:child_process';

const html = process.env.PACKMASTER_TEST_BASELINE
  ? execFileSync('git', ['show', 'HEAD:index.html'], { encoding: 'utf8' })
  : fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('const normalizeMatchText');
const end = html.indexOf('const waitForLabelRender', start);
const context = {};
vm.runInNewContext(html.slice(start, end) + '; globalThis.hasQtyWarning = hasQtyWarning; globalThis.isTotalOnly = typeof isTikTokTotalOnlyContinuation === "function" ? isTikTokTotalOnlyContinuation : undefined;', context);
const footer = 'Qty Total: 1 Order ID: 123456 In transit by: 08/12/2026 23:59 Product Name SKU Seller SKU Qty';

test('recognizes only a complete TikTok total-only continuation', () => {
  assert.equal(context.isTotalOnly(footer, [], 1), true);
  assert.equal(context.isTotalOnly(footer + ' unknown product', [], 1), false);
  assert.equal(context.isTotalOnly(footer, [{ text: 'item', qty: 1 }], 1), false);
  assert.equal(context.isTotalOnly(footer, [], null), false);
});

test('a correctly named TikTok order moves to Ready after its total-only page is merged', () => {
  const begin = html.indexOf('if (currentOrderId) {', html.indexOf('let currentOrderId = null'));
  const finish = html.indexOf('\n              allNewOrders.push({', begin);
  assert.ok(begin > -1 && finish > begin);
  const code = 'for (let once = 0; once < 1; once++) { ' + html.slice(begin, finish) + ' }';
  function merge(text, declared, existingWarning = false) {
    const parent = { orderId: '123456', sourceFileName: 'x.pdf', parsedItems: [{text: 'item', qty: 1}], parserWarning: existingWarning, tracking: 'TH1' };
    const env = { allNewOrders: [parent], currentOrderId: '123456', file: {name: 'x.pdf'},
      parsedItems: [], declaredTotalQty: declared, parserWarning: true, fullText: text, platform: 'TIKTOK',
      trackingMatch: null, pdfImage: '', i: 2, isTikTokTotalOnlyContinuation: context.isTotalOnly };
    vm.runInNewContext(code, env);
    assert.equal(env.allNewOrders[1].isContinuation, true);
    const displayStart = html.indexOf('const LiveMappedOrders = useMemo');
    const displayEnd = html.indexOf('const historicalSnapshot = useMemo', displayStart);
    const [mapped] = vm.runInNewContext(html.slice(displayStart, displayEnd) + '\nLiveMappedOrders;', {
      orders: [parent], useMemo: fn => fn(), reviewOverridesApi: null,
      getMatchResult: () => ({ status: 'matched', rule: { shortName: 'Value 5' } }),
      getAggregatedShortName: name => name, hasQtyWarning: context.hasQtyWarning
    });
    return { mapped, flags: exceptions.getExceptionFlags(mapped) };
  }
  const { mapped, flags } = merge(footer, 1);
  assert.equal(mapped.displayItems.join(', '), 'Value 5');
  assert.equal(flags.ready, true);
  assert.equal(merge(footer + ' unexpected row', 1).flags.reviewSku, true);
  assert.equal(merge(footer, 1, true).flags.reviewSku, true);
  assert.equal(merge(footer.replace('Total: 1', 'Total: 2'), 2).flags.reviewQty, true);
});
