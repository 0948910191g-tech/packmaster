(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PackMasterNameHistory = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STORAGE_KEY = 'packmasterNameChangeHistoryV1';
  const MAX_ENTRIES = 500;
  const ALLOWED_ACTIONS = new Set([
    'add_local',
    'edit_local',
    'delete_local',
    'replace_binding',
    'unbind_alias',
    'resolve_conflict',
    'split_aliases',
    'import_names',
    'import_registry'
  ]);

  const FILTER_GROUPS = {
    all: null,
    add_edit: new Set(['add_local', 'edit_local']),
    replace_unbind: new Set(['replace_binding', 'unbind_alias', 'delete_local', 'resolve_conflict', 'split_aliases']),
    import: new Set(['import_names', 'import_registry'])
  };

  function actionLabel(action) {
    switch (action) {
      case 'add_local': return 'เพิ่มตะกร้า 1:1';
      case 'edit_local': return 'แก้ชื่อแพ็ก';
      case 'delete_local': return 'ลบตะกร้า';
      case 'replace_binding': return 'แทนที่ข้อความเดิม';
      case 'unbind_alias': return 'ปลดการผูก';
      case 'resolve_conflict': return 'แก้ชื่อขัดกัน';
      case 'split_aliases': return 'แยกเป็น 1:1';
      case 'import_names': return 'นำเข้าชื่อสินค้า';
      case 'import_registry': return 'นำเข้าทะเบียน';
      default: return String(action || 'อัปเดต');
    }
  }

  function sanitizeEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const action = ALLOWED_ACTIONS.has(raw.action) ? raw.action : null;
    const summary = String(raw.summary || '').trim();
    if (!action || !summary) return null;
    const platform = raw.platform === 'SHOPEE' || raw.platform === 'TIKTOK' ? raw.platform : null;
    const id = String(raw.id || `hist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const at = typeof raw.at === 'string' && !Number.isNaN(Date.parse(raw.at))
      ? raw.at
      : new Date().toISOString();
    return {
      id,
      at,
      action,
      platform,
      summary,
      before: raw.before == null ? null : String(raw.before),
      after: raw.after == null ? null : String(raw.after)
    };
  }

  function loadHistory(storage, key = STORAGE_KEY) {
    try {
      if (!storage || typeof storage.getItem !== 'function') return [];
      const raw = storage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(sanitizeEntry).filter(Boolean).slice(0, MAX_ENTRIES);
    } catch {
      return [];
    }
  }

  function appendHistory(storage, event, key = STORAGE_KEY) {
    const existing = loadHistory(storage, key);
    const clean = sanitizeEntry(event);
    if (!clean) {
      return { ok: false, entries: existing, error: 'Invalid history event' };
    }
    const next = [clean, ...existing].slice(0, MAX_ENTRIES);
    try {
      if (!storage || typeof storage.setItem !== 'function') {
        return { ok: false, entries: existing, error: 'Storage unavailable' };
      }
      storage.setItem(key, JSON.stringify(next));
      return { ok: true, entries: next, error: null };
    } catch (error) {
      return {
        ok: false,
        entries: existing,
        error: error && error.message ? error.message : String(error)
      };
    }
  }

  function filterHistory(entries, groupId = 'all') {
    const list = Array.isArray(entries) ? entries : [];
    const allowed = FILTER_GROUPS[groupId];
    if (!allowed) return list;
    return list.filter(entry => allowed.has(entry.action));
  }

  return {
    STORAGE_KEY,
    MAX_ENTRIES,
    ALLOWED_ACTIONS: [...ALLOWED_ACTIONS],
    FILTER_GROUPS: Object.keys(FILTER_GROUPS),
    actionLabel,
    loadHistory,
    appendHistory,
    filterHistory
  };
});
