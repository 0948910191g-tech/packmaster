import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const integrity = require('../packmaster-sku-integrity.js');
const matcher = require('../packmaster-sku-matcher.js');
const preview = require('../packmaster-restore-preview.js');
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

const sampleRulesWithConflicts = () => [
  { id: 1, keyword: 'HOYA Baby Pink 1', shortName: 'เด้งชม 1' },
  { id: 1777342120530, keyword: 'LAVENDER  6', shortName: 'เย็น ม.6' },
  { id: 1775706284411, keyword: 'LAVENDER (6)', shortName: 'เย็นม่วง 6' },
  { id: 1775542347979, keyword: 'MENTHOL  12', shortName: 'เย็นฟ้า12' },
  { id: 'rule-7', keyword: 'MENTHOL (12)', shortName: 'เย็นฟ้า 12' },
  { id: 2, keyword: 'HOYA Baby Purple 6', shortName: 'เด้งม่วง 6' }
];

const options = { normalize: matcher.normalizeMatchText, idPrefix: 'restore-test' };

test('resolveConflicts passes through clean rules with no conflicts', () => {
  const prepared = integrity.prepareRules([
    { id: 1, keyword: 'HOYA Baby Pink 1', shortName: 'เด้งชม 1' },
    { id: 2, keyword: 'HOYA Baby Purple 6', shortName: 'เด้งม่วง 6' }
  ], options);
  const resolved = integrity.resolveConflicts(prepared, {}, options);
  assert.equal(resolved.ok, true);
  assert.equal(resolved.rules.length, 2);
  assert.equal(resolved.unresolved.length, 0);
  assert.equal(resolved.applied.length, 0);
  assert.equal(resolved.excludedRules.length, 0);
  assert.notEqual(resolved.rules[0], prepared.rules[0], 'must clone rule objects');
});

test('resolveConflicts fails closed when input shape is invalid or contains invalid rules', () => {
  assert.equal(integrity.resolveConflicts(null, {}, options).ok, false);
  const invalidPrepared = integrity.prepareRules([{ id: 1, keyword: '', shortName: 'bad' }], options);
  assert.equal(integrity.resolveConflicts(invalidPrepared, {}, options).ok, false);
});

test('resolveConflicts fails closed when conflicts are unresolved or partially resolved', () => {
  const prepared = integrity.prepareRules(sampleRulesWithConflicts(), options);
  assert.equal(prepared.ok, false);
  assert.equal(prepared.report.conflicts.length, 2);

  const none = integrity.resolveConflicts(prepared, {}, options);
  assert.equal(none.ok, false);
  assert.deepEqual(none.rules, []);
  assert.equal(none.unresolved.length, 2);

  const partial = integrity.resolveConflicts(prepared, {
    'lavender 6': { action: 'keep', ruleId: 1775706284411 }
  }, options);
  assert.equal(partial.ok, false);
  assert.deepEqual(partial.rules, []);
  assert.equal(partial.unresolved.length, 1);
  assert.equal(partial.unresolved[0].normalizedKeyword, 'menthol 12');
});

test('resolveConflicts fails closed on unknown or forged ruleId', () => {
  const prepared = integrity.prepareRules(sampleRulesWithConflicts(), options);
  const forged = integrity.resolveConflicts(prepared, {
    'lavender 6': { action: 'keep', ruleId: 'nonexistent-id' },
    'menthol 12': { action: 'skip' }
  }, options);
  assert.equal(forged.ok, false);
  assert.deepEqual(forged.rules, []);
  assert.equal(forged.unresolved.length, 1);
  assert.equal(forged.unresolved[0].normalizedKeyword, 'lavender 6');
});

test('resolveConflicts supports mixed keep/skip decisions without silently dropping safe rules', () => {
  const prepared = integrity.prepareRules(sampleRulesWithConflicts(), options);
  const resolved = integrity.resolveConflicts(prepared, {
    'lavender 6': { action: 'keep', ruleId: '1775706284411' },
    'menthol 12': { action: 'skip' }
  }, options);

  assert.equal(resolved.ok, true);
  assert.equal(resolved.unresolved.length, 0);
  assert.equal(resolved.applied.length, 2);
  assert.equal(resolved.rules.length, 3);
  assert.deepEqual(resolved.rules.map(r => r.keyword), [
    'HOYA Baby Pink 1',
    'LAVENDER (6)',
    'HOYA Baby Purple 6'
  ]);
  assert.equal(resolved.excludedRules.length, 3);
  assert.deepEqual(resolved.excludedRules.map(r => r.keyword), [
    'LAVENDER  6',
    'MENTHOL  12',
    'MENTHOL (12)'
  ]);

  const rechecked = integrity.prepareRules(resolved.rules, options);
  assert.equal(rechecked.ok, true);
  assert.equal(rechecked.report.conflicts.length, 0);
});

test('resolveConflicts supports skip-all decisions preserving all non-conflicting rules', () => {
  const prepared = integrity.prepareRules(sampleRulesWithConflicts(), options);
  const resolved = integrity.resolveConflicts(prepared, {
    'lavender 6': { action: 'skip' },
    'menthol 12': { action: 'skip' }
  }, options);

  assert.equal(resolved.ok, true);
  assert.deepEqual(resolved.rules.map(r => r.keyword), ['HOYA Baby Pink 1', 'HOYA Baby Purple 6']);
  assert.equal(resolved.excludedRules.length, 4);
  assert.equal(integrity.prepareRules(resolved.rules, options).report.conflicts.length, 0);
});

test('formatSkuConflictResolutionSummary returns empty string when nothing applied and formats Thai summary', () => {
  assert.equal(preview.formatSkuConflictResolutionSummary(null), '');
  assert.equal(preview.formatSkuConflictResolutionSummary({ applied: [] }), '');

  const prepared = integrity.prepareRules(sampleRulesWithConflicts(), options);
  const resolved = integrity.resolveConflicts(prepared, {
    'lavender 6': { action: 'keep', ruleId: 1775706284411 },
    'menthol 12': { action: 'skip' }
  }, options);
  const text = preview.formatSkuConflictResolutionSummary(resolved);
  assert.match(text, /จัดการ SKU conflict 2 กลุ่ม/);
  assert.match(text, /ข้าม 3 กฎที่ขัดกัน/);
  assert.match(text, /นำเข้า SKU Rules 3 กฎ/);
  assert.match(text, /"lavender 6": เลือก "LAVENDER \(6\)" → "เย็นม่วง 6"/);
  assert.match(text, /"menthol 12": ข้ามทั้งกลุ่ม/);
});

test('index.html exposes per-group conflict resolution UI and gates Replace Workspace until resolved', () => {
  const fileHandler = html.slice(html.indexOf('const handleWorkspaceRestoreFile'), html.indexOf('const handleConfirmWorkspaceRestore'));
  assert.equal(fileHandler.includes('throw new Error(`Backup มี SKU conflict'), false, 'restore file check must not reject entire backup on alias conflict');
  assert.match(fileHandler, /preparedSkuRules:\s*preparedRules/);
  assert.match(fileHandler, /skuConflictResolutions:\s*\{\}/);
  assert.match(fileHandler, /preparedRules\.report\.invalid\.length\s*>\s*0/);

  const confirmHandler = html.slice(html.indexOf('const handleConfirmWorkspaceRestore'), html.indexOf('const handleExportPDF'));
  const resolveIndex = confirmHandler.indexOf('skuIntegrityApi.resolveConflicts(');
  const confirmIndex = confirmHandler.indexOf('window.confirm(');
  assert.ok(resolveIndex > 0, 'confirm handler must resolve conflicts');
  assert.ok(resolveIndex < confirmIndex, 'unresolved conflicts must be blocked before confirm dialog');
  assert.match(confirmHandler, /formatSkuConflictResolutionSummary/);
  assert.match(confirmHandler, /if \(!verifiedRestoreRules\.ok\)/);

  assert.match(html, /data-pm-restore-sku-conflicts/);
  assert.match(html, /data-pm-restore-conflict-group=/);
  assert.match(html, /data-pm-action="restore-skip-all-sku-conflicts"/);
  assert.match(html, /disabled=\{workspaceBusy \|\| unresolvedRestoreConflictCount > 0\}/);
});

console.log('PackMaster restore SKU conflict resolution tests passed');
