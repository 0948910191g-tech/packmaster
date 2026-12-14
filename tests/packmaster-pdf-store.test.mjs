import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pdfStore = require('../packmaster-pdf-store.js');
const printFlow = require('../packmaster-print-flow.js');

test('MAX_PDF_BATCH_PAGES is 1000 and buildPrintChunks splits 1000 orders into 10 chunks of 100', () => {
  assert.equal(pdfStore.MAX_PDF_BATCH_PAGES, 1000);
  const chunks = pdfStore.buildPrintChunks(1000, 100);
  assert.equal(chunks.length, 10);
  assert.deepEqual(chunks[0], { index: 0, start: 0, end: 100, label: 'ชุดที่ 1 (1–100)' });
  assert.deepEqual(chunks[9], { index: 9, start: 900, end: 1000, label: 'ชุดที่ 10 (901–1000)' });
});

test('sliceOrdersForChunk slices exact 100-item ranges without duplicating or dropping items', () => {
  const orders = Array.from({ length: 1000 }, (_, i) => ({ id: `ord-${i + 1}`, sourcePage: i + 1 }));
  const first = pdfStore.sliceOrdersForChunk(orders, 0, 100);
  const last = pdfStore.sliceOrdersForChunk(orders, 9, 100);
  assert.equal(first.length, 100);
  assert.equal(first[0].id, 'ord-1');
  assert.equal(first[99].id, 'ord-100');
  assert.equal(last.length, 100);
  assert.equal(last[0].id, 'ord-901');
  assert.equal(last[99].id, 'ord-1000');
});

test('findOrdersWithoutImage accepts on-demand orders with pdfBlobKey and sourcePage while rejecting empty orders', () => {
  const missing = printFlow.findOrdersWithoutImage([
    { id: 'legacy-1', pdfImage: 'data:image/jpeg;base64,abc' },
    { id: 'blob-1', pdfImage: '', pdfBlobKey: 'sha256-xyz', sourcePage: 42 },
    { id: 'broken-1', pdfImage: '' }
  ]);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].id, 'broken-1');
});
