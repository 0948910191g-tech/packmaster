import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('packmaster-name-history module persists newest-first, caps at 500, filters cleanly, and never throws on quota errors', () => {
  const historyApi = require('../packmaster-name-history.js');
  const map = new Map();
  const storage = {
    getItem: key => map.get(key) ?? null,
    setItem: (key, val) => map.set(key, val)
  };

  assert.equal(historyApi.MAX_ENTRIES, 500);
  const actions = [
    'add_local', 'edit_local', 'delete_local', 'replace_binding',
    'unbind_alias', 'resolve_conflict', 'split_aliases', 'import_names', 'import_registry'
  ];
  for (const action of actions) {
    const res = historyApi.appendHistory(storage, {
      action,
      platform: 'SHOPEE',
      summary: `ทดสอบ ${action}`,
      before: 'เก่า',
      after: 'ใหม่'
    });
    assert.equal(res.ok, true);
  }
  const loaded = historyApi.loadHistory(storage);
  assert.equal(loaded.length, 9);
  assert.equal(loaded[0].action, 'import_registry', 'newest event must appear first');
  assert.ok(loaded[0].id && loaded[0].at && loaded[0].summary);

  assert.equal(historyApi.filterHistory(loaded, 'all').length, 9);
  assert.equal(historyApi.filterHistory(loaded, 'add_edit').length, 2);
  assert.equal(historyApi.filterHistory(loaded, 'replace_unbind').length, 5);
  assert.equal(historyApi.filterHistory(loaded, 'import').length, 2);

  // Cap at 500
  for (let i = 0; i < 510; i++) {
    historyApi.appendHistory(storage, { action: 'add_local', platform: 'TIKTOK', summary: `รายการ ${i}` });
  }
  assert.equal(historyApi.loadHistory(storage).length, 500);

  // Never throw when storage is full
  const fullStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); }
  };
  const failed = historyApi.appendHistory(fullStorage, { action: 'add_local', summary: 'ทดสอบเต็ม' });
  assert.equal(failed.ok, false);
  assert.match(String(failed.error), /QuotaExceededError/);
});

test('ชื่อสินค้า includes ประวัติการแก้ไขและอัปเดต tab, filter chips, nameTransferPanel, and auto-logging hooks', () => {
  assert.match(html, /packmaster-name-history\.js/, 'index.html must load packmaster-name-history.js');
  assert.match(html, /ประวัติการแก้ไขและอัปเดต/, 'tab label must exist');
  assert.match(html, /data-pm-view="name-history"/, 'name-history view must exist');
  assert.match(html, /data-pm-name-history-table/, 'history table must exist');
  for (const action of [
    'add_local', 'edit_local', 'delete_local', 'replace_binding',
    'unbind_alias', 'resolve_conflict', 'split_aliases', 'import_names', 'import_registry'
  ]) {
    assert.match(html, new RegExp(`action:\\s*'${action}'`), `index.html must record ${action} events`);
  }
});
