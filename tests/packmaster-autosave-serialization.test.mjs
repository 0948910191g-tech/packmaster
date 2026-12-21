import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const start = html.indexOf('        if (!activeBatchId || !activeBatch || !batchApi || !batchStorageReady || batchLoading');
const end = html.indexOf('      }, [\n        activeBatchId,', start);
assert.ok(start > 0 && end > start);
const effectBody = html.slice(start, end);

test('cancelled waiting autosave never writes after a newer effect replaces it', async () => {
  const writes = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let first = true;
  const context = {
    activeBatchId: 'batch', activeBatch: { id: 'batch' }, batchStorageReady: true,
    batchLoading: false, cloudMode: false, loadingStatus: { active: false },
    reviewSummary: {}, orders: [], saveTrackerRef: { current: null },
    pendingAutosaveFlushRef: { current: null }, autosaveInFlightRef: { current: null },
    setTimeout: () => 1, clearTimeout() {}, upsertBatchMeta() {}, setUnsavedWarning() {},
    setCloudBatchError() {}, showToast() {}, crossTabApi: {}, console,
    batchApi: {
      buildBatchMeta(batch) { return { id: batch.id }; },
      async saveBatch(batch) { writes.push(batch.id); if (first) { first = false; await gate; } return batch; }
    }
  };
  vm.createContext(context);
  const install = () => vm.runInContext(`(() => {${effectBody}})()`, context);
  const cleanupA = install();
  const promiseA = context.pendingAutosaveFlushRef.current();
  cleanupA();
  context.activeBatch = { id: 'B' };
  const cleanupB = install();
  const flushB = context.pendingAutosaveFlushRef.current;
  const promiseB = flushB();
  assert.equal(flushB(), promiseB, 'concurrent flush calls share one job');
  cleanupB();
  context.activeBatch = { id: 'C' };
  install();
  const promiseC = context.pendingAutosaveFlushRef.current();
  release();
  assert.equal(await promiseA, true);
  assert.equal(await promiseB, false);
  assert.equal(await promiseC, true);
  assert.deepEqual(writes, ['batch', 'C']);
});


 test('newer pending save can recover after preceding save fails', async () => {
  const writes = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const context = {
    activeBatchId: 'batch', activeBatch: { id: 'A' }, batchStorageReady: true,
    batchLoading: false, cloudMode: false, loadingStatus: { active: false },
    reviewSummary: {}, orders: [], saveTrackerRef: { current: null },
    pendingAutosaveFlushRef: { current: null }, autosaveInFlightRef: { current: null },
    setTimeout: () => 1, clearTimeout() {}, upsertBatchMeta() {}, setUnsavedWarning() {},
    setCloudBatchError() {}, showToast() {}, crossTabApi: {}, console: {error() {}},
    batchApi: { buildBatchMeta(batch) { return {id: batch.id}; }, async saveBatch(batch) {
      writes.push(batch.id); if (batch.id === 'A') { await gate; throw new Error('storage temporarily unavailable'); } return batch;
    }}
  };
  vm.createContext(context);
  const install = () => vm.runInContext(`(() => {${effectBody}})()`, context);
  const cleanupA = install();
  const a = context.pendingAutosaveFlushRef.current();
  cleanupA(); context.activeBatch = {id: 'B'}; install();
  const b = context.pendingAutosaveFlushRef.current();
  release();
  assert.equal(await a, false);
  assert.equal(await b, true);
  assert.deepEqual(writes, ['A', 'B']);
});

test('failed current autosave remains available for retry', async () => {
  let attempts = 0;
  const context = { activeBatchId: 'batch', activeBatch: {id:'A'}, batchStorageReady: true, batchLoading: false, cloudMode: false, loadingStatus: {active:false}, reviewSummary: {}, orders: [], saveTrackerRef: {current:null}, pendingAutosaveFlushRef: {current:null}, autosaveInFlightRef: {current:null}, setTimeout: () => 1, clearTimeout() {}, upsertBatchMeta() {}, setUnsavedWarning() {}, setCloudBatchError() {}, showToast() {}, crossTabApi: {}, console: {error() {}}, batchApi: {buildBatchMeta: b => b, async saveBatch(b) { if (++attempts === 1) throw new Error('temporary'); return b; }} };
  vm.createContext(context);
  vm.runInContext(`(() => {${effectBody}})()`, context);
  assert.equal(await context.pendingAutosaveFlushRef.current(), false);
  assert.equal(typeof context.pendingAutosaveFlushRef.current, 'function');
  assert.equal(await context.pendingAutosaveFlushRef.current(), true);
  assert.equal(attempts, 2);
});
