(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PackMasterSkuIntegrity = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const defaultNormalize = (value) => String(value == null ? '' : value).trim().toLowerCase().replace(/\s+/g, ' ');

  const nextUniqueId = (usedIds, prefix = 'rule') => {
    const used = usedIds instanceof Set ? usedIds : new Set();
    let index = 1;
    let candidate = `${prefix}-${index}`;
    while (used.has(candidate)) candidate = `${prefix}-${++index}`;
    return candidate;
  };

  const prepareRules = (input, options = {}) => {
    const normalize = typeof options.normalize === 'function' ? options.normalize : defaultNormalize;
    const idPrefix = String(options.idPrefix || 'rule');
    const rows = Array.isArray(input) ? input.map(rule => ({ ...rule })) : [];
    const report = { invalid: [], duplicateIds: [], sameOutputDuplicates: [], conflicts: [], rekeyed: [] };
    const usedIds = new Set();
    const firstById = new Map();
    rows.forEach((rule, index) => {
      const keyword = typeof rule.keyword === 'string' ? rule.keyword.trim() : '';
      const shortName = typeof rule.shortName === 'string' ? rule.shortName.trim() : '';
      if (!keyword || !shortName) report.invalid.push({ index, rule });
      rule.keyword = keyword;
      rule.shortName = shortName;

      let idKey = rule.id == null ? '' : String(rule.id);
      if (!idKey || usedIds.has(idKey)) {
        if (idKey) report.duplicateIds.push({ id: rule.id, firstIndex: firstById.get(idKey), duplicateIndex: index });
        const replacement = nextUniqueId(usedIds, idPrefix);
        report.rekeyed.push({ index, from: rule.id ?? null, to: replacement });
        rule.id = replacement;
        idKey = replacement;
      }
      usedIds.add(idKey);
      if (!firstById.has(idKey)) firstById.set(idKey, index);
    });

    const groups = new Map();
    rows.forEach((rule, index) => {
      const key = normalize(rule.keyword);
      if (!key) return;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ index, rule, outputKey: normalize(rule.shortName) });
    });
    groups.forEach((entries, normalizedKeyword) => {
      if (entries.length < 2) return;
      const outputs = new Set(entries.map(entry => entry.outputKey));
      const detail = {
        normalizedKeyword,
        indexes: entries.map(entry => entry.index),
        rules: entries.map(entry => ({ ...entry.rule }))
      };
      if (outputs.size === 1) report.sameOutputDuplicates.push(detail);
      else report.conflicts.push({ ...detail, outputs: Array.from(outputs) });
    });

    return {
      ok: report.invalid.length === 0 && report.conflicts.length === 0,
      rules: rows,
      report
    };
  };

  const resolveConflicts = (prepared, resolutions, options = {}) => {
    const validPrepared = Boolean(prepared)
      && Array.isArray(prepared.rules)
      && Boolean(prepared.report)
      && Array.isArray(prepared.report.conflicts)
      && Array.isArray(prepared.report.invalid);
    if (!validPrepared || prepared.report.invalid.length > 0) {
      return { ok: false, rules: [], unresolved: [], applied: [], excludedRules: [], report: (prepared && prepared.report) || null };
    }
    if (prepared.report.conflicts.length === 0) {
      return {
        ok: true,
        rules: prepared.rules.map(rule => ({ ...rule })),
        unresolved: [],
        applied: [],
        excludedRules: [],
        report: prepared.report
      };
    }

    const excludedIndexes = new Set();
    const unresolved = [];
    const applied = [];

    prepared.report.conflicts.forEach(conflict => {
      const decision = resolutions && typeof resolutions === 'object' ? resolutions[conflict.normalizedKeyword] : null;
      if (decision && decision.action === 'skip') {
        conflict.indexes.forEach(idx => excludedIndexes.add(idx));
        applied.push({
          normalizedKeyword: conflict.normalizedKeyword,
          action: 'skip',
          keptRule: null,
          excludedRules: conflict.rules.map(rule => ({ ...rule }))
        });
      } else if (decision && decision.action === 'keep' && decision.ruleId != null && String(decision.ruleId) !== '') {
        const matchPos = conflict.rules.findIndex(rule => String(rule.id) === String(decision.ruleId));
        if (matchPos === -1) {
          unresolved.push(conflict);
        } else {
          conflict.indexes.forEach((idx, i) => {
            if (i !== matchPos) excludedIndexes.add(idx);
          });
          applied.push({
            normalizedKeyword: conflict.normalizedKeyword,
            action: 'keep',
            keptRule: { ...conflict.rules[matchPos] },
            excludedRules: conflict.rules.filter((_, i) => i !== matchPos).map(rule => ({ ...rule }))
          });
        }
      } else {
        unresolved.push(conflict);
      }
    });

    const excludedRules = prepared.rules
      .filter((_, idx) => excludedIndexes.has(idx))
      .map(rule => ({ ...rule }));

    if (unresolved.length > 0) {
      return { ok: false, rules: [], unresolved, applied, excludedRules, report: prepared.report };
    }

    const candidateRules = prepared.rules
      .filter((_, idx) => !excludedIndexes.has(idx))
      .map(rule => ({ ...rule }));

    const verified = prepareRules(candidateRules, options);
    if (!verified.ok) {
      return { ok: false, rules: [], unresolved: verified.report.conflicts, applied, excludedRules, report: verified.report };
    }

    return { ok: true, rules: verified.rules, unresolved: [], applied, excludedRules, report: verified.report };
  };

  return {
    nextUniqueId,
    prepareRules,
    resolveConflicts
  };
});
