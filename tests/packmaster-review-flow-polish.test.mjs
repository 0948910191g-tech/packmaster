import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('Review header exposes + เพิ่มไฟล์ PDF button beside Save PDF targeting the active batch upload view', () => {
  const headerStart = html.indexOf('className="pm-review-header-card"');
  assert.ok(headerStart > 0, 'Review header card must exist');
  const header = html.slice(headerStart, headerStart + 3200);
  const savePdfIdx = header.indexOf('Save PDF ▾');
  const addPdfIdx = header.indexOf('เพิ่มไฟล์ PDF');
  assert.ok(savePdfIdx > 0, 'Save PDF dropdown must exist in Review header');
  assert.ok(addPdfIdx > 0, '+ เพิ่มไฟล์ PDF button must exist in Review header');
  assert.match(header, /data-pm-action="add-pdf"[\s\S]{0,160}navigateView\(activeBatchId \? 'upload' : 'batches'\)/,
    '+ เพิ่มไฟล์ PDF must navigate to upload for the active batch');
});

test('Review screen removes redundant bottom action dock while keeping top header print/export controls', () => {
  assert.doesNotMatch(html, /data-pm-review-action-dock/, 'redundant bottom action dock must be removed');
  assert.doesNotMatch(html, /data-pm-review-action-bar/, 'redundant bottom action bar must be removed');
  assert.match(html, /data-pm-action="print"/, 'top header print button must remain');
  assert.match(html, /data-pm-action="print-ready"/, 'print-ready action must remain');
  assert.match(html, /data-pm-action="save-pdf"/, 'save-pdf action must remain');
});

test('Review pagination defaults to 50 and offers 50 / 100 / 150 / 200 options', () => {
  assert.match(html, /const \[reviewPageSize, setReviewPageSize\] = useState\(50\);/, 'default reviewPageSize must be 50');
  const paginationMatch = html.match(/<select[^>]*value=\{reviewPageSize\}[\s\S]*?<\/select>/);
  assert.ok(paginationMatch, 'review page size selector must exist');
  const selectHtml = paginationMatch[0];
  for (const size of ['50', '100', '150', '200']) {
    assert.match(selectHtml, new RegExp(`<option value="${size}">${size}/หน้า</option>`),
      `pagination options must include ${size}/หน้า`);
  }
  assert.doesNotMatch(selectHtml, /value="12"|value="24"|value="48"/, 'legacy 12/24/48 options must be removed');
});

test('scrollToTop helper runs on review pagination, page size change, registry pagination, and view switch', () => {
  assert.match(html, /const scrollToTop = \(\) =>/, 'scrollToTop helper must be defined');
  assert.match(html, /window\.scrollTo\(\{ top: 0, left: 0, behavior: 'auto' \}\)/, 'scrollToTop must reset window scroll position');
  assert.match(html, /useEffect\(\(\) => \{\s*scrollToTop\(\);\s*\}, \[activeView\]\);/, 'switching activeView must scroll back to top');
  assert.match(html, /onClick=\{\(\)=>\{setReviewPage\(p=>Math\.max\(1,p-1\)\);scrollToTop\(\);\}\}/, 'review previous page button must scroll to top');
  assert.match(html, /onClick=\{\(\)=>\{setReviewPage\(p=>Math\.min\(reviewDisplayPageCount,p\+1\)\);scrollToTop\(\);\}\}/, 'review next page button must scroll to top');
  assert.match(html, /setReviewPageSize\(Number\(e\.target\.value\)\);setReviewPage\(1\);scrollToTop\(\);/, 'review page size change must scroll to top');
  assert.match(html, /setRegistryNamePage\(page => Math\.max\(1, page - 1\)\); scrollToTop\(\);/, 'registry previous page button must scroll to top');
  assert.match(html, /setRegistryNamePage\(page => Math\.min\(registryNamePageCount, page \+ 1\)\); scrollToTop\(\);/, 'registry next page button must scroll to top');
});
