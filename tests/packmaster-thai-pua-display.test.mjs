import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const skuNorm = require('../packmaster-sku-normalization.js');
const reviewDisplay = require('../packmaster-review-keyword-suggestions.js');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../packmaster.css', import.meta.url), 'utf8');

test('repairThaiPdfGlyphs + formatReviewDisplayText convert legacy Thai PUA glyphs to readable Thai without mutating callers', () => {
  // U+F706 = ้ (mai tho), U+F701 = ิ (sara i), U+F70A = ่ (mai ek), U+F710 = ั (mai han-akat)
  const raw = 'น้ำ\uF70Aน\uF701ม ท\uF701ชช\uF719\uF70Aเป\uF702ยก ห\uF70Aอ 3 แผ\uF70Aน ร\uF710ก';
  const repaired = skuNorm.repairThaiPdfGlyphs(raw);
  assert.doesNotMatch(repaired, /[\uF700-\uF71A]/, 'PUA glyphs must be converted to standard Thai code points');
  assert.ok(repaired.includes('ห่อ'), 'must render ห่อ cleanly');
  assert.ok(repaired.includes('แผ่น'), 'must render แผ่น cleanly');

  const display = reviewDisplay.formatReviewDisplayText('ทิชชู\uF70Aเปียก ห\uF70Aอ 5');
  assert.equal(display, 'ทิชชู่เปียก ห่อ 5');
  // Original string reference is untouched
  assert.ok(raw.includes('\uF70A'));
});

test('index.html routes binding labels, bound aliases, and custom basket text through formatThaiDisplay', () => {
  assert.match(html, /const formatThaiDisplay = \(value\) =>/, 'formatThaiDisplay helper must be defined');
  assert.match(html, /repairThaiPdfGlyphs/, 'formatThaiDisplay must reuse repairThaiPdfGlyphs');
  assert.match(html, /formatThaiDisplay\(lp\.productText\)/, 'custom basket / active binding labels must use formatThaiDisplay');
  assert.match(html, /formatThaiDisplay\(pair\.productText\)/, 'registry bound alias chips must use formatThaiDisplay');
  assert.match(html, /formatThaiDisplay\(product\.productText\)/, 'custom baskets table must use formatThaiDisplay');
});

test('active platform card in ทะเบียน Marketplace has crisp 2px #5b4bd6 border and inactive dimming', () => {
  assert.match(css, /\.pm-reg-mini-card\.is-active\s*\{[^}]*2px\s+solid\s+#5b4bd6/s,
    'active platform card must show a crisp 2px #5b4bd6 border');
  assert.match(css, /\.pm-reg-mini-card:not\(\.is-active\)/,
    'inactive platform card should be subtly dimmed for instant scannability');
});
