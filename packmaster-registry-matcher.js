(function (root, factory) {
  const api = factory(typeof module !== 'undefined' && module.exports
    ? require('./packmaster-sku-normalization.js')
    : root.PackMasterSkuNormalization);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PackMasterRegistryMatcher = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (skuNormalization) {
  'use strict';

  if (!skuNormalization) throw new Error('Seller SKU normalization module is required');
  const PLATFORMS = new Set(['TIKTOK', 'SHOPEE']);
  const SCHEMA = 'packmaster-registry-sku-assignments';
  const LOCAL_ASSIGNMENTS_KEY = 'packmasterRegistrySkuAssignmentsV1';
  // Seller SKU: space-sensitive canonical form. Same meaning as before for external callers.
  const normalizeSku = skuNormalization.normalizeSellerSku;
  // Catalog, alias and Local product text: spaces are not significant (see sku module).
  const normalizeMatchKey = skuNormalization.normalizeMatchKey;
  const normalizeCatalogPart = value => normalizeMatchKey(value);
  const newAssignments = () => ({ schema: SCHEMA, version: 1, entries: [] });

  const catalogVariantKey = entry =>
    entry?.modelId ? null : (String(entry?.variantName || '').trim() || null);

  const assignmentKey = entry => {
    const sellerSku = normalizeSku(entry?.sellerSku);
    if (sellerSku) return JSON.stringify(['seller_sku', entry.platform, sellerSku]);
    return JSON.stringify([
      'catalog_row',
      entry?.platform,
      String(entry?.productId || '').trim(),
      entry?.modelId || null,
      catalogVariantKey(entry)
    ]);
  };

  const hasSameAssignmentTarget = (existing, incoming) =>
    existing.productId === incoming.productId &&
    (existing.modelId || null) === (incoming.modelId || null) &&
    ((existing.modelId || null) !== null || (existing.variantName || null) === (incoming.variantName || null));

  const sameTarget = (entry, candidate, platform) => entry.platform === platform &&
    entry.productId === candidate.productId &&
    (entry.modelId || null) === (candidate.modelId || null) &&
    ((entry.modelId || null) !== null || (entry.variantName || null) === (candidate.variantName || null));
  const aliasKey = (platform, pair) => JSON.stringify([platform, normalizeSku(pair?.sellerSku),
    normalizeCatalogPart(pair?.productText), normalizeCatalogPart(pair?.variantText)]);

  function validateAssignments(candidate) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) ||
        candidate.schema !== SCHEMA || ![1, 2].includes(candidate.version) ||
        !Array.isArray(candidate.entries) || candidate.entries.length > 10000) {
      throw new Error('Invalid registry SKU assignments');
    }
    const seen = new Set();
    const seenAliases = new Set();
    const entries = candidate.entries.map(entry => {
      const unsupportedManualField = Object.keys(entry || {}).some(key => key.startsWith('manualSku') &&
        !['manualSkuAliases', 'manualSkuRegistryProductName'].includes(key));
      const hasManualFields = Object.prototype.hasOwnProperty.call(entry || {}, 'manualSkuAliases') ||
        Object.prototype.hasOwnProperty.call(entry || {}, 'manualSkuRegistryProductName') ||
        Object.prototype.hasOwnProperty.call(entry || {}, 'manualSkuAlias') ||
        Object.prototype.hasOwnProperty.call(entry || {}, 'manualSkuCatalogText');
      if ((candidate.version === 1 && hasManualFields) || unsupportedManualField ||
          (candidate.version === 2 && (Object.prototype.hasOwnProperty.call(entry || {}, 'manualSkuAlias') ||
            Object.prototype.hasOwnProperty.call(entry || {}, 'manualSkuCatalogText') ||
            (Object.prototype.hasOwnProperty.call(entry || {}, 'manualSkuAliases') && !Array.isArray(entry.manualSkuAliases))))) {
        throw new Error('Invalid or unsupported manual SKU alias metadata');
      }
      if (candidate.version === 2 && Array.isArray(entry?.manualSkuAliases) && entry.manualSkuAliases.some(pair =>
        !pair || typeof pair !== 'object' || Array.isArray(pair) ||
        typeof pair.sellerSku !== 'string' ||
        typeof pair.productText !== 'string' || typeof pair.variantText !== 'string' ||
        Object.keys(pair).some(key => !['sellerSku', 'productText', 'variantText'].includes(key)))) {
        throw new Error('Invalid manual SKU alias pair metadata');
      }
      const sellerSku = normalizeSku(entry?.sellerSku);
      const productId = typeof entry?.productId === 'string' ? entry.productId.trim() : '';
      const modelId = entry?.modelId || null;
      const variantName = typeof entry?.variantName === 'string' && entry.variantName.trim()
        ? entry.variantName.trim()
        : null;
      const manualSkuAliases = Array.isArray(entry?.manualSkuAliases) ? entry.manualSkuAliases.map(pair => ({
        sellerSku: typeof pair?.sellerSku === 'string' ? pair.sellerSku.trim() : '',
        productText: typeof pair?.productText === 'string' ? pair.productText.trim() : '',
        variantText: typeof pair?.variantText === 'string' ? pair.variantText.trim() : ''
      })) : [];
      const identityType = sellerSku ? 'seller_sku' : entry?.identityType;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
          !PLATFORMS.has(entry.platform) ||
          !productId ||
          typeof entry.shortName !== 'string' || !entry.shortName.trim() ||
          entry.shortName.length > 150 ||
          (modelId !== null && typeof modelId !== 'string') ||
          (candidate.version === 1 && (entry?.manualSkuAliases || entry?.manualSkuRegistryProductName || entry?.manualSkuAlias || entry?.manualSkuCatalogText)) ||
          (candidate.version === 2 && entry?.manualSkuAlias) ||
          manualSkuAliases.some(pair => !pair.productText || (!pair.variantText && entry.platform !== 'SHOPEE') || (pair.sellerSku && !normalizeSku(pair.sellerSku)) ||
            !normalizeCatalogPart(pair.productText) || (pair.variantText && !normalizeCatalogPart(pair.variantText))) ||
          (manualSkuAliases.length && (candidate.version !== 2 || typeof entry.manualSkuRegistryProductName !== 'string' || !entry.manualSkuRegistryProductName.trim())) ||
          (!manualSkuAliases.length && entry?.manualSkuRegistryProductName !== undefined) ||
          (!sellerSku && identityType !== 'catalog_row')) {
        throw new Error('Invalid registry SKU assignment entry');
      }
      const clean = {
        platform: entry.platform,
        identityType,
        sellerSku: sellerSku || null,
        productId,
        modelId,
        variantName,
        shortName: entry.shortName.trim(),
        ...(entry.userConfirmed === true ? { userConfirmed: true } : {}),
        ...(manualSkuAliases.length ? { manualSkuAliases, manualSkuRegistryProductName: entry.manualSkuRegistryProductName.trim() } : {})
      };
      const key = assignmentKey(clean);
      if (seen.has(key)) throw new Error('Duplicate registry identity assignment');
      seen.add(key);
      for (const pair of clean.manualSkuAliases || []) {
        const key = aliasKey(clean.platform, pair);
        if (seenAliases.has(key)) throw new Error('Duplicate manual SKU alias identity');
        seenAliases.add(key);
      }
      return clean;
    });
    return { schema: SCHEMA, version: entries.some(entry => entry.manualSkuAliases?.length) ? 2 : candidate.version, entries };
  }

  const preparedAssignmentsCache = typeof WeakMap === 'function' ? new WeakMap() : null;

  // Callers may retain this snapshot while the source assignment object is immutable.
  // The returned entries are validated copies and never alias the caller's array.
  function prepareAssignments(candidate) {
    const store = validateAssignments(candidate);
    const byKey = new Map(store.entries.map(entry => [assignmentKey(entry), entry]));
    return Object.freeze({ source: candidate, store, byKey });
  }

  function getPreparedAssignments(candidate) {
    if (preparedAssignmentsCache && candidate && typeof candidate === 'object' && Array.isArray(candidate.entries)) {
      const cached = preparedAssignmentsCache.get(candidate);
      if (cached && cached.entriesRef === candidate.entries && cached.entriesLength === candidate.entries.length && cached.version === candidate.version) {
        return cached.prepared;
      }
      const prepared = prepareAssignments(candidate);
      preparedAssignmentsCache.set(candidate, {
        prepared,
        entriesRef: candidate.entries,
        entriesLength: candidate.entries.length,
        version: candidate.version
      });
      return prepared;
    }
    return prepareAssignments(candidate);
  }

  const evidenceKey = (platform, evidence) => {
    // Duplicated SKUs can be resolved by an exact catalog row. Preserve that
    // identity even when the evidence carries the original Seller SKU.
    if (evidence?.identityType === 'catalog_row') {
      if (!evidence.candidate) return '';
      return assignmentKey({
        platform,
        identityType: 'catalog_row',
        sellerSku: null,
        productId: evidence.candidate.productId,
        modelId: evidence.candidate.modelId || null,
        variantName: evidence.candidate.variantName || null,
        shortName: 'catalog-row-key'
      });
    }
    const sellerSku = normalizeSku(evidence?.sellerSku);
    if (sellerSku && (!evidence.identityType || evidence.identityType === 'seller_sku')) {
      return JSON.stringify(['seller_sku', platform, sellerSku]);
    }
    return '';
  };

  function makeAssignment(platform, evidence, shortName) {
    const candidate = evidence?.candidate;
    const key = evidenceKey(platform, evidence);
    if (!PLATFORMS.has(platform) || evidence?.status !== 'found' || !candidate ||
        candidate.platform !== platform || !key ||
        typeof shortName !== 'string' || !shortName.trim()) {
      throw new Error('An exact unique registry identity and internal name are required');
    }
    return validateAssignments({
      ...newAssignments(),
      entries: [{
        platform,
        identityType: evidence.identityType || (normalizeSku(evidence.sellerSku) ? 'seller_sku' : 'catalog_row'),
        sellerSku: evidence.identityType === 'catalog_row' ? null : (evidence.sellerSku || null),
        productId: candidate.productId,
        modelId: candidate.modelId || null,
        variantName: candidate.variantName || null,
        shortName
      }]
    }).entries[0];
  }

  function upsertAssignment(current, platform, evidence, shortName, options = {}) {
    const store = validateAssignments(current);
    const assignment = makeAssignment(platform, evidence, shortName);
    const existing = store.entries.find(entry => assignmentKey(entry) === assignmentKey(assignment));
    if (existing && !hasSameAssignmentTarget(existing, assignment)) {
      throw new Error('Seller SKU identity conflict; review the existing mapping before changing its product or variant');
    }
    const aliasTargets = store.entries.filter(entry => entry.manualSkuAliases?.length && sameTarget(entry, assignment, platform));
    if (!options.resolveConflict && (aliasTargets.length > 1 || (aliasTargets.length && (!existing || aliasTargets[0] !== existing)))) {
      throw new Error('This registry row has manual PDF aliases under a different assignment key; review aliases before changing its identity');
    }
    const replacement = {
      ...assignment,
      ...(options.userConfirmed === true || existing?.userConfirmed === true ? { userConfirmed: true } : {}),
      ...(existing?.manualSkuAliases?.length
        ? {
            manualSkuAliases: existing.manualSkuAliases,
            manualSkuRegistryProductName: existing.manualSkuRegistryProductName
          }
        : {})
    };
    return validateAssignments({
      ...store,
      entries: [
        ...store.entries.filter(entry => assignmentKey(entry) !== assignmentKey(assignment)),
        replacement
      ]
    });
  }

  function canonicalEvidence(index, platform, evidence) {
    const candidate = evidence?.candidate;
    const sku = normalizeSku(candidate?.sellerSku);
    const candidates = sku ? index?.[platform]?.sellerSkus?.get(sku) || [] : [];
    const same = c => c.platform === platform && c.productId === candidate.productId &&
      (c.modelId || null) === (candidate.modelId || null) &&
      (candidate.modelId || (c.variantName || null) === (candidate.variantName || null));
    if (evidence?.status === 'found' && candidates.length === 1 && same(candidates[0])) {
      if (evidence.sellerSku && normalizeSku(evidence.sellerSku) !== sku) {
        return evidence;
      }
      return {
        ...evidence,
        identityType: 'seller_sku',
        sellerSku: candidate.sellerSku,
        requestedSellerSku: (normalizeSku(evidence.sellerSku) && normalizeSku(evidence.sellerSku) !== normalizeSku(candidate.sellerSku))
          ? evidence.sellerSku
          : (evidence.requestedSellerSku || null)
      };
    }
    return evidence;
  }

  // An explicit save confirms the selected name for this exact row, including
  // any legacy catalog-key name, without deleting historical assignments.
  function saveConfirmedAssignment(current, index, platform, evidence, shortName) {
    current = validateAssignments(current);
    if (evidence?.status !== 'found') {
      throw new Error('Confirmed registry assignment requires productId');
    }

    const canonical = canonicalEvidence(index, platform, evidence);
    const trimmed = typeof shortName === 'string' ? shortName.trim() : '';
    const candidateTarget = canonical.candidate;
    const catalogKey = evidenceKey(platform, { ...evidence, identityType: 'catalog_row' });

    // Pre-sync existing entries on the same row or catalogKey to the confirmed shortName
    const syncedEntries = current.entries.map(entry => {
      if (entry.platform === platform && (sameTarget(entry, candidateTarget, platform) || assignmentKey(entry) === catalogKey)) {
        return { ...entry, shortName: trimmed };
      }
      return entry;
    });

    let next = upsertAssignment({ ...current, entries: syncedEntries }, platform, canonical, trimmed, { resolveConflict: true, userConfirmed: true });
    next = validateAssignments({
      ...next,
      entries: next.entries.map(entry => {
        if (entry.platform === platform && (sameTarget(entry, candidateTarget, platform) || assignmentKey(entry) === catalogKey)) {
          return { ...entry, shortName: trimmed, userConfirmed: true };
        }
        return entry;
      })
    });
    const extraSku = canonical.requestedSellerSku || evidence?.requestedSellerSku || evidence?.sellerSku;
    const normalizedExtraSku = normalizeSku(extraSku);
    if (normalizedExtraSku && (canonical.identityType === 'catalog_row' || normalizedExtraSku !== normalizeSku(canonical.sellerSku))) {
      const extraSkuRows = index?.[platform]?.sellerSkus?.get(normalizedExtraSku) || [];
      if (extraSkuRows.length === 1 && sameTarget(extraSkuRows[0], canonical.candidate, platform)) {
        next = upsertAssignment(next, platform, { ...canonical, identityType: 'seller_sku', sellerSku: extraSku }, trimmed, { resolveConflict: true, userConfirmed: true });
      }
    }
    return next;
  }

  function upsertManualSkuAlias(current, index, platform, sourceItem, selectedCandidate, shortName, identityApi, options = {}) {
    const store = validateAssignments(current);
    const sourceSku = identityApi?.extractSellerSku?.(platform, sourceItem);
    const catalogPair = identityApi?.extractCatalogPair?.(platform, sourceItem);
    const normalizedSku = normalizeSku(sourceSku);
    const normalizedPair = catalogPair?.map(normalizeCatalogPart) || [];
    const candidate = selectedCandidate && {
      platform,
      productId: String(selectedCandidate.productId || (platform === 'SHOPEE' && selectedCandidate.itemId) || '').trim(),
      modelId: selectedCandidate.modelId || null,
      variantName: selectedCandidate.variantName || null,
      productName: String(selectedCandidate.productName || selectedCandidate.title || '').trim()
    };
    // Shopee's parser retains the complete product/variant text as one field.
    // Confirm that exact field; never invent a variant or use a loose title match.
    const hasExplicitCatalog = normalizedPair.length === 2 && normalizedPair[0] &&
      (normalizedPair[1] || (platform === 'SHOPEE' && catalogPair[1] === ''));
    if (!PLATFORMS.has(platform) || !index?.[platform] || !hasExplicitCatalog ||
        !candidate?.productId || typeof shortName !== 'string' || !shortName.trim()) {
      throw new Error('An explicit PDF catalog product and variant, selected registry row, and internal name are required');
    }
    const knownSkuRows = index[platform].sellerSkus.get(normalizedSku) || [];
    if (!options.confirmedExplicitTarget && knownSkuRows.length) {
      throw new Error('This PDF Seller SKU already exists in the registry; verify its existing identity before binding');
    }
    const registryRows = index[platform].registryRows || [];
    const sameSelectedRow = row => row.platform === platform && row.productId === candidate.productId &&
      (row.modelId || null) === candidate.modelId && (row.variantName || null) === candidate.variantName;
    const selectedRows = registryRows.filter(sameSelectedRow);
    if (selectedRows.length !== 1) {
      throw new Error('The selected product or variant is missing or not unique in the current registry');
    }
    const registryProductName = String(selectedRows[0].productName || '').trim();
    if (!registryProductName || (candidate.productName && candidate.productName !== registryProductName)) {
      throw new Error('The selected product title conflicts with the current registry');
    }
    const catalogEvidence = identityApi.resolve(index, platform, { catalogText: catalogPair.join(' ') });
    if (!options.confirmedExplicitTarget && (catalogEvidence.status === 'ambiguous' ||
        (catalogEvidence.status === 'found' && !sameSelectedRow(catalogEvidence.candidate)))) {
      throw new Error('The exact PDF product and variant conflict with the selected registry row; verify the source or use this name for this order only');
    }
    const pair = { sellerSku: sourceSku || '', productText: catalogPair[0], variantText: catalogPair[1] };
    const sameManualTarget = (entry, target) => sameTarget(entry, target, platform);
    const conflictingAlias = store.entries.find(entry => entry.platform === platform &&
      (entry.manualSkuAliases || []).some(existing => aliasKey(platform, existing) === aliasKey(platform, pair)) &&
      !sameManualTarget(entry, candidate));
    if (conflictingAlias) throw new Error('This exact PDF SKU and product/variant pair is already assigned to a different registry row');
    const existingTarget = store.entries.filter(entry => sameManualTarget(entry, candidate));
    if (options.confirmedConflictEntries !== undefined &&
        JSON.stringify(options.confirmedConflictEntries) !== JSON.stringify(existingTarget)) {
      throw new Error('ชื่อหรือข้อมูลที่ขัดกันเปลี่ยนแล้ว กรุณาตรวจและยืนยันใหม่');
    }
    if (new Set(existingTarget.map(entry => entry.shortName)).size > 1 && options.confirmedConflictEntries === undefined) {
      const error = new Error('สินค้าตัวเลือกเดียวกันมีชื่อภายในต่างกัน: ' + [...new Set(existingTarget.map(entry => entry.shortName))].join(' / '));
      error.code = 'registry_name_conflict';
      error.conflictingEntries = existingTarget.map(entry => JSON.parse(JSON.stringify(entry)));
      throw error;
    }
    // A model ID is the variant identity even when an older catalog assignment
    // omitted its display name. Reuse that key instead of inserting a duplicate.
    const base = existingTarget.find(entry => (entry.manualSkuAliases || []).some(existing => aliasKey(platform, existing) === aliasKey(platform, pair))) ||
      existingTarget.find(entry => entry.identityType === 'catalog_row') || existingTarget[0] || {
      platform,
      identityType: 'catalog_row',
      sellerSku: null,
      productId: candidate.productId,
      modelId: candidate.modelId,
      variantName: candidate.variantName,
      shortName: shortName.trim()
    };
    // B6: the row was matched by productId, model and variant above, so a title edit keeps the same row.
    // Re-binding after a title edit needs the user to confirm the current title; the stored title is updated below.
    const staleAliasTitle = existingTarget.some(entry => entry.manualSkuAliases?.length &&
      entry.manualSkuRegistryProductName !== registryProductName);
    if (staleAliasTitle && options.confirmedRegistryProductName !== registryProductName) {
      const err = new Error('The selected registry product title changed after the existing alias was saved; confirm the current title to re-bind this alias');
      err.code = 'registry_alias_title_changed';
      err.previousProductNames = [...new Set(existingTarget.filter(entry => entry.manualSkuAliases?.length).map(entry => entry.manualSkuRegistryProductName).filter(Boolean))];
      err.currentProductName = registryProductName;
      throw err;
    }
    const existingAliases = base.manualSkuAliases || [];
    const samePair = existingAliases.some(existing => aliasKey(platform, existing) === aliasKey(platform, pair));
    if (existingAliases.length > 0 && !samePair && !options.replaceExistingAlias) {
      const err = new Error('แถวทะเบียนนี้ผูกข้อความไว้แล้ว — ระบบล็อก 1:1 ไม่ให้ผูกซ้อน กรุณาเลือกแทนที่ของเดิม (Replace) หรือสร้างรายการแยกอิสระ');
      err.code = 'registry_alias_already_bound';
      err.existingAliases = existingAliases.map(existing => ({ ...existing }));
      err.existingShortName = base.shortName;
      throw err;
    }
    const nextAliases = samePair
      ? existingAliases
      : (options.replaceExistingAlias ? [pair] : [...existingAliases, pair]);
    const incoming = { ...base, variantName: candidate.variantName, shortName: shortName.trim(), manualSkuAliases: nextAliases,
      manualSkuRegistryProductName: registryProductName };
    // A confirmed title is stored on every alias-bearing entry of this row, so none keeps the old title.
    const nextEntries = store.entries.filter(entry => entry !== base).map(entry => sameManualTarget(entry, candidate)
      ? { ...entry, shortName: shortName.trim(), ...(entry.manualSkuAliases?.length ? { manualSkuRegistryProductName: registryProductName } : {}) }
      : entry);
    nextEntries.push(incoming);
    return validateAssignments({ ...store, version: 2, entries: nextEntries });
  }

  function contradictsLabelDetail(item, shortName, platform, identityApi) {
    const key = value => normalizeMatchKey(value).normalize('NFC').replace(/ํ้า|้ํา/g, '้ำ');
    const isPlaceholderVariant = value => {
      const trimmed = String(value || '').trim();
      return !trimmed || /^(?:default|ค่าเริ่มต้น|-+)$/i.test(trimmed);
    };
    const pair = (platform && identityApi?.extractCatalogPair)
      ? identityApi.extractCatalogPair(platform, item)
      : item?.catalogPair;
    const rawVariant = String(pair?.[1] || '').trim();
    const hasVariant = !isPlaceholderVariant(rawVariant);
    const variantKey = hasVariant ? key(rawVariant) : '';
    const titleKey = key(pair?.[0] || item?.text || '');
    const name = key(shortName);
    // Per-attribute variant-first rule (TikTok & Shopee):
    // when a variant specifies an attribute (color, scent, formula, volume, pack),
    // trust the variant; otherwise fall back to the product title.
    const different = patterns => {
      const variantHits = variantKey ? patterns.filter(re => re.test(variantKey)) : [];
      const left = variantHits.length ? variantHits : patterns.filter(re => re.test(titleKey));
      const right = patterns.filter(re => re.test(name));
      return left.length === 1 && right.length === 1 && left[0] !== right[0];
    };
    if (different([/ชมพู|เด้งชม/, /ม่วง/])) {
      return `สีบนป้ายไม่ตรงกับชื่อที่ตั้ง ("${shortName}")`;
    }
    if (different([/WHITEMUSK/, /ENGLISHPEAR|กลิ่นENGLISH|ถุงมือENGLISH/, /ออริจินอล/, /JASMINE|มะลิ/, /LAVENDER|ลาเวนเดอร์/])) {
      return `กลิ่นบนป้ายไม่ตรงกับชื่อที่ตั้ง ("${shortName}")`;
    }
    if (different([/ไม่มีน้ำหอม/, /(?<!ไม่)มีน้ำหอม/])) {
      return `สูตรน้ำหอมบนป้ายไม่ตรงกับชื่อที่ตั้ง ("${shortName}")`;
    }
    const litres = text => [...text.matchAll(/(\d+(?:\.\d+)?)(?:ลิตร|L(?![A-Z]))/g)].map(m => Number(m[1]));
    const variantVols = variantKey ? litres(variantKey) : [];
    const volumes = new Set(variantVols.length ? variantVols : litres(titleKey));
    if (volumes.size > 1) {
      return `ปริมาตรบนป้ายขัดกันเอง: ${[...volumes].map(v => `${v}L`).join(' vs ')}`;
    }
    const nameVols = litres(name);
    if (volumes.size && nameVols.some(v => !volumes.has(v))) {
      return `ปริมาตรบนป้าย (${[...volumes].map(v => `${v}L`).join(', ')}) ไม่ตรงกับชื่อที่ตั้ง ("${shortName}")`;
    }
    const packs = text => {
      const values = [...text.matchAll(/(\d+)ห่อ(?:แถม(\d+))?/g)];
      return values.length === 1 ? Number(values[0][1]) + Number(values[0][2] || 0) : null;
    };
    const count = (variantKey && variantKey.includes('ห่อ')) ? packs(variantKey) : packs(titleKey);
    const shorthand = name.match(/^(?:เด้งม่วง|เด้งชม(?:พู)?|ม่วง|ชม(?:พู)?|HOYAVALUE)([1-9]\d*)$/);
    const expected = shorthand ? Number(shorthand[1]) : packs(name);
    if (count !== null && expected !== null && count !== expected) {
      return `จำนวนห่อบนป้าย (${count} ห่อ) ไม่ตรงกับชื่อที่ตั้ง ("${shortName}" = ${expected} ห่อ)`;
    }
    return null;
  }

  function contradictsLabel(item, shortName, platform, identityApi) {
    return Boolean(contradictsLabelDetail(item, shortName, platform, identityApi));
  }

  function formatConflictReason(input) {
    if (!input) return 'ตรวจสอบ SKU';
    const detail = input.conflictDetail || input;
    const reason = input.reason || detail.reason || '';
    const summary = typeof detail.summary === 'string' ? detail.summary.trim() : '';
    if (summary) return summary;
    const candidateNames = [...new Set((Array.isArray(detail.candidates) ? detail.candidates : [])
      .map(c => String(typeof c === 'string' ? c : c?.shortName || '').trim())
      .filter(Boolean))];
    const count = Number(input.evidence?.candidateCount || detail.candidateCount || 0);
    if (reason === 'registry_name_conflict_or_stale') {
      return candidateNames.length >= 2
        ? `ชื่อเก่าในระบบไม่ตรงกัน: "${candidateNames.join('" vs "')}"`
        : 'ชื่อที่ผูกไว้ในทะเบียนขัดกันหรือไม่ตรงกัน';
    }
    if (reason === 'legacy_name_conflict') {
      return candidateNames.length >= 2
        ? `ชื่อขัดกัน: "${candidateNames.join('" vs "')}"`
        : 'ชื่อใหม่และชื่อเดิมในระบบขัดกัน';
    }
    if (reason === 'label_name_conflict') {
      return 'ข้อความบนป้ายขัดกันเองหรือขัดกับชื่อที่ตั้งไว้';
    }
    if (reason === 'duplicate_seller_sku') {
      return count > 0 ? `พบ Seller SKU ซ้ำ ${count} รายการในทะเบียน` : 'พบ Seller SKU ซ้ำหลายรายการในทะเบียน';
    }
    if (reason === 'duplicate_catalog_text') {
      return count > 0 ? `พบชื่อสินค้า/ตัวเลือกซ้ำ ${count} รายการในทะเบียน` : 'พบชื่อสินค้า/ตัวเลือกซ้ำหลายรายการในทะเบียน';
    }
    if (reason === 'local_catalog_conflict') {
      return 'พบข้อมูลสินค้า Local ซ้ำหรือชนกับทะเบียน Marketplace';
    }
    if (reason === 'duplicate_manual_sku_alias') {
      return 'พบข้อความจับคู่ซ้ำหลายรายการในทะเบียน';
    }
    if (reason === 'registry_identity_changed') {
      return 'ชื่อสินค้าในทะเบียนเปลี่ยนไปจากตอนที่ผูกไว้ — กรุณายืนยันใหม่';
    }
    if (reason === 'legacy_identity_conflict') {
      return 'ข้อความเดิมในระบบจับคู่ได้หลายรายการที่ขัดกัน';
    }
    return reason ? `ตรวจสอบ SKU (${reason})` : 'ตรวจสอบ SKU';
  }

  function makeConflictDetail(reason, { summary = '', candidates = [], evidence = null } = {}) {
    const cleanCandidates = [];
    const seen = new Set();
    for (const c of candidates) {
      const shortName = String(c?.shortName || '').trim();
      if (!shortName) continue;
      const pairKey = c?.aliasPair
        ? `${normalizeSku(c.aliasPair.sellerSku)}|${normalizeCatalogPart(c.aliasPair.productText)}|${normalizeCatalogPart(c.aliasPair.variantText)}`
        : '';
      const key = `${shortName}::${c?.source || ''}::${c?.localProductId || c?.assignmentKey || ''}::${pairKey}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cleanCandidates.push({ ...c, shortName });
    }
    const detail = {
      reason,
      summary: summary || formatConflictReason({ reason, evidence, conflictDetail: { reason, candidates: cleanCandidates } }),
      candidates: cleanCandidates
    };
    if (evidence?.candidateCount) detail.candidateCount = Number(evidence.candidateCount);
    return detail;
  }

  // A stored legacy key may only reorder this row, never substitute another item.
  function sameRowContent(a, b) {
    const chars = text => Array.from(text.replace(/\s/g, '')).sort().join('');
    if (chars(a) === chars(b)) return true;
    // The column reader removes isolated Thai combining marks at truncation edges.
    return chars(a.replace(/(?:^|\s)\p{M}+(?=\s|$)/gu, '')) === chars(b);
  }

  // Compare exact saved names only. A missing trailing unit is safe when
  // the same single pack count is printed on the source row.
  function equivalentShopeeNames(item, current, legacy, identityApi) {
    const a = normalizeMatchKey(current), b = normalizeMatchKey(legacy);
    if (a === b) return true;
    // Only recognize glove abbreviations when both saved names independently
    // agree with the complete printed variant, including the pack count.
    if (item.catalogPair && normalizeMatchKey(item.catalogPair[0]).includes('WASHGLOVES')) {
      const variant = normalizeMatchKey(item.catalogPair[1]).match(/^([1-9]\d*)ห่อ(?:กลิ่น)?(ENGLISHPEAR|WHITEMUSK)$/);
      if (variant) {
        const agrees = name => {
          const parts = name.match(/^ถุงมือ(?:กลิ่น)?(ENGLISHPEAR|ENGLISH|WHITEMUSK)([1-9]\d*)(?:ห่อ)?$/);
          return parts && parts[2] === variant[1] &&
            (parts[1] === 'ENGLISH' ? 'ENGLISHPEAR' : parts[1]) === variant[2];
        };
        if (agrees(a) && agrees(b)) return true;
      }
    }
    const bare = a.length < b.length ? a : b;
    const full = a.length < b.length ? b : a;
    if (full !== bare + 'ห่อ') return false;
    const count = bare.match(/(\d+)$/)?.[1];
    const label = normalizeMatchKey(item.text);
    if (!count || /แถม|\+|หรือ/.test(label)) return false;
    const packs = [...label.matchAll(/(\d+)ห่อ/g)];
    return packs.length === 1 && packs[0][1] === count &&
      !contradictsLabel(item, current, 'SHOPEE', identityApi) &&
      !contradictsLabel(item, legacy, 'SHOPEE', identityApi);
  }

  function findPreSplitShopeeMatches(index, item, assignments, identityApi, prepared) {
    if (!item?.text) return { matched: [], ambiguous: null };
    const store = prepared && prepared.source === assignments ? prepared.store : validateAssignments(assignments);
    const candidateTexts = new Set();
    for (const row of (index?.SHOPEE?.localProducts || [])) {
      if (!normalizeSku(row.sellerSku) && !String(row.variantText || '').trim() &&
          row.productText && sameRowContent(row.productText, item.text)) {
        candidateTexts.add(row.productText);
      }
    }
    for (const entry of store.entries) {
      if (entry.platform !== 'SHOPEE' || !Array.isArray(entry.manualSkuAliases)) continue;
      for (const pair of entry.manualSkuAliases) {
        if (!normalizeSku(pair.sellerSku) && !String(pair.variantText || '').trim() &&
            pair.productText && sameRowContent(pair.productText, item.text)) {
          candidateTexts.add(pair.productText);
        }
      }
    }
    const matched = [];
    for (const savedText of candidateTexts) {
      const res = matchExact(index, 'SHOPEE', { text: savedText }, assignments, identityApi, prepared);
      if (res.status === 'ambiguous') {
        return { matched: [], ambiguous: res };
      }
      if (res.status === 'matched' && ['local_product_exact_verified', 'registry_manual_alias_exact_verified'].includes(res.reason)) {
        matched.push({ ...res, legacyRowMatch: true });
      }
    }
    return { matched, ambiguous: null };
  }

  function match(index, platform, item, assignments, identityApi, prepared) {
    const activePrepared = prepared && prepared.source === assignments
      ? prepared
      : getPreparedAssignments(assignments);
    const current = matchExact(index, platform, item, assignments, identityApi, activePrepared);
    if (!item?.text || !identityApi?.resolve) return current;
    const conflict = (reason, detailOpts = {}) => ({
      status: 'ambiguous',
      reason,
      evidence: current.evidence,
      conflictDetail: makeConflictDetail(reason, { evidence: current.evidence, ...detailOpts })
    });
    const toCandidate = (res, fallbackSource, extra = {}) => {
      const hasRegistryAssignment = res.assignment && !res.assignment.localProductId && res.assignment.platform;
      return {
        shortName: res.rule.shortName,
        source: res.identityType || fallbackSource,
        localProductId: res.assignment?.localProductId || null,
        assignmentKey: hasRegistryAssignment ? assignmentKey(res.assignment) : null,
        aliasPair: res.matchedAliasPair || null,
        ...extra
      };
    };
    let selected = current;
    if (platform === 'SHOPEE') {
      const canRetryLegacy = (current.reason === 'catalog_text_not_found' ||
          current.reason === 'manual_alias_catalog_pair_mismatch' ||
          current.status === 'matched') &&
        !identityApi.extractSellerSku?.(platform, item);
      // Only retry an absent catalog key. Never override identity or assignment errors.
      if (item.legacyRowText && typeof item.legacyRowText === 'string' &&
          canRetryLegacy && sameRowContent(item.legacyRowText, item.text)) {
        const legacy = matchExact(index, platform, { text: item.legacyRowText }, assignments, identityApi, activePrepared);
        if (legacy.status === 'ambiguous') return conflict('legacy_identity_conflict', {
          summary: legacy.conflictDetail?.summary || undefined,
          candidates: legacy.conflictDetail?.candidates || []
        });
        if (legacy.status === 'matched' && ['local_product_exact_verified', 'registry_manual_alias_exact_verified'].includes(legacy.reason)) {
          if (current.status === 'matched') {
            if (!equivalentShopeeNames(item, current.rule.shortName, legacy.rule.shortName, identityApi)) {
              return conflict('legacy_name_conflict', {
                candidates: [
                  toCandidate(current, 'current'),
                  toCandidate(legacy, 'legacy', { legacyRowText: item.legacyRowText })
                ]
              });
            }
          } else selected = { ...legacy, legacyRowMatch: true };
        }
      }
      // Recover pre-column-split single-string Shopee entries when catalogPair matches exact row content.
      if (canRetryLegacy && Array.isArray(item.catalogPair) && item.catalogPair[0]) {
        const { matched: preSplit, ambiguous: preSplitAmbiguous } = findPreSplitShopeeMatches(index, item, assignments, identityApi, activePrepared);
        if (preSplitAmbiguous) {
          return conflict(preSplitAmbiguous.reason || 'legacy_identity_conflict', {
            summary: preSplitAmbiguous.conflictDetail?.summary || undefined,
            candidates: preSplitAmbiguous.conflictDetail?.candidates || []
          });
        }
        if (preSplit.length > 0) {
          const pool = selected.status === 'matched' ? [selected, ...preSplit] : preSplit;
          const distinct = [];
          for (const entry of pool) {
            if (!distinct.some(prev => equivalentShopeeNames(item, prev.rule.shortName, entry.rule.shortName, identityApi))) {
              distinct.push(entry);
            }
          }
          if (distinct.length > 1) {
            return conflict('legacy_name_conflict', {
              candidates: pool.map(entry => toCandidate(entry, entry === selected ? 'current' : 'legacy'))
            });
          }
          if (selected.status !== 'matched') {
            selected = preSplit[0];
          }
        }
      }
    }
    if (selected.status === 'matched' && (platform === 'SHOPEE' || platform === 'TIKTOK')) {
      const labelReason = contradictsLabelDetail(item, selected.rule.shortName, platform, identityApi);
      if (labelReason) {
        return conflict('label_name_conflict', {
          summary: labelReason,
          candidates: [toCandidate(selected, selected.identityType || 'matched')]
        });
      }
    }
    return selected;
  }

  function matchExact(index, platform, item, assignments, identityApi, prepared) {
    if (!identityApi || typeof identityApi.resolve !== 'function') {
      return { status: 'unmatched', reason: 'registry_identity_unavailable' };
    }
    if (!PLATFORMS.has(platform)) return { status: 'unmatched', reason: 'invalid_platform' };
    let evidence = identityApi.resolve(index, platform, item);
    const localPair = identityApi.extractCatalogPair?.(platform, item);
    const localSku = identityApi.extractSellerSku?.(platform, item);
    if (localPair?.[0] && typeof localPair?.[1] === 'string') {
      const localMatches = (index?.[platform]?.localProducts || []).filter(row =>
        normalizeCatalogPart(row.productText) === normalizeCatalogPart(localPair[0]) &&
        normalizeCatalogPart(row.variantText) === normalizeCatalogPart(localPair[1]) &&
        normalizeSku(row.sellerSku) === normalizeSku(localSku));
      if (localMatches.length > 1 || (localMatches.length === 1 && evidence.status !== 'not_found')) {
        return {
          status: 'ambiguous',
          reason: 'local_catalog_conflict',
          evidence,
          conflictDetail: makeConflictDetail('local_catalog_conflict', {
            evidence,
            candidates: localMatches.map(row => ({ shortName: row.shortName, source: 'local_product', localProductId: row.id }))
          })
        };
      }
      if (localMatches.length === 1) {
        const row = localMatches[0];
        return { status: 'matched', reason: 'local_product_exact_verified', identityType: 'local_product',
          sellerSku: normalizeSku(localSku) || null, evidence,
          assignment: { localProductId: row.id, shortName: row.shortName },
          rule: { keyword: localPair.join(' | '), shortName: row.shortName } };
      }
    }
    const store = prepared && prepared.source === assignments ? prepared.store : validateAssignments(assignments);

    const sourceSku = identityApi.extractSellerSku?.(platform, item);
    const sourcePair = identityApi.extractCatalogPair?.(platform, item);
    const hasCompleteSourcePair = sourcePair?.[0] && (sourcePair?.[1] || (platform === 'SHOPEE' && sourcePair?.[1] === ''));
    if (hasCompleteSourcePair) {
      const sourceAlias = { sellerSku: sourceSku || '', productText: sourcePair[0], variantText: sourcePair[1] };
      const matchingAliases = store.entries.filter(entry => entry.platform === platform &&
        (entry.manualSkuAliases || []).some(pair => aliasKey(platform, pair) === aliasKey(platform, sourceAlias)));
      if (matchingAliases.length > 1) {
        return {
          status: 'ambiguous',
          reason: 'duplicate_manual_sku_alias',
          evidence,
          conflictDetail: makeConflictDetail('duplicate_manual_sku_alias', {
            evidence,
            candidates: matchingAliases.map(entry => ({ shortName: entry.shortName, source: 'manual_alias', assignmentKey: assignmentKey(entry) }))
          })
        };
      }
      if (matchingAliases.length === 1) {
        const assignment = matchingAliases[0];
        const currentRows = index[platform]?.registryRows || [];
        const sameCurrentTarget = row => sameTarget(assignment, row, platform) &&
          (row.variantName || null) === (assignment.variantName || null) &&
          String(row.productName || '').trim() === assignment.manualSkuRegistryProductName;
        if (currentRows.filter(sameCurrentTarget).length !== 1) {
          return {
            status: 'ambiguous',
            reason: 'registry_identity_changed',
            evidence,
            conflictDetail: makeConflictDetail('registry_identity_changed', {
              evidence,
              candidates: [{ shortName: assignment.shortName, source: 'manual_alias', assignmentKey: assignmentKey(assignment) }]
            })
          };
        }
        const matchedRow = currentRows.find(sameCurrentTarget);
        const rowSku = normalizeSku(matchedRow?.sellerSku);
        const conflictingEntries = store.entries.filter(entry =>
          entry.platform === platform &&
          (sameTarget(entry, assignment, platform) || (rowSku && assignmentKey(entry) === JSON.stringify(['seller_sku', platform, rowSku]))) &&
          entry.shortName !== assignment.shortName
        );
        if (conflictingEntries.length > 0) {
          return {
            status: 'ambiguous',
            reason: 'registry_name_conflict_or_stale',
            evidence,
            conflictDetail: makeConflictDetail('registry_name_conflict_or_stale', {
              evidence,
              candidates: [
                { shortName: assignment.shortName, source: 'manual_alias', assignmentKey: assignmentKey(assignment) },
                ...conflictingEntries.map(entry => ({ shortName: entry.shortName, source: entry.identityType || 'registry', assignmentKey: assignmentKey(entry) }))
              ]
            })
          };
        }
        const matchedAliasPair = (assignment.manualSkuAliases || []).find(pair => aliasKey(platform, pair) === aliasKey(platform, sourceAlias)) || null;
        return {
          status: 'matched',
          reason: 'registry_manual_alias_exact_verified',
          identityType: sourceSku ? 'manual_seller_sku_alias' : 'manual_catalog_alias',
          sellerSku: normalizeSku(sourceSku) || null,
          evidence,
          assignment: { ...assignment },
          matchedAliasPair: matchedAliasPair ? { ...matchedAliasPair } : null,
          rule: { keyword: normalizeSku(sourceSku) || sourcePair.join(' | '), shortName: assignment.shortName }
        };
      }
    }

    if (evidence.status === 'ambiguous') {
      const ambReason = evidence.reason || 'duplicate_registry_identity';
      return {
        status: 'ambiguous',
        reason: ambReason,
        evidence,
        conflictDetail: makeConflictDetail(ambReason, { evidence })
      };
    }

    const normSellerSku = normalizeSku(evidence?.sellerSku);
    const directKey = normSellerSku ? JSON.stringify(['seller_sku', platform, normSellerSku]) : null;
    const directAssignment = directKey
      ? (prepared && prepared.source === assignments ? prepared.byKey.get(directKey) : store.entries.find(entry => assignmentKey(entry) === directKey))
      : null;

    if (directAssignment) {
      if (evidence.status === 'not_found' && evidence.reason === 'seller_sku_not_found') {
        evidence = {
          status: 'found',
          identityType: 'seller_sku',
          sellerSku: evidence.sellerSku,
          candidate: {
            platform,
            sellerSku: directAssignment.sellerSku,
            productId: directAssignment.productId,
            productName: '',
            modelId: directAssignment.modelId || null,
            variantName: directAssignment.variantName || null
          }
        };
      }
    }

    // A confirmed PDF alias takes precedence over title-only fallback.
    // The catalog target must still be unique and unchanged.
    const catalogOnlyPair = evidence.identityType === 'catalog_row' &&
      typeof identityApi.extractCatalogPair === 'function' &&
      !identityApi.extractSellerSku(platform, item) &&
      (identityApi.extractCatalogPair(platform, item)?.[1] ||
        (platform === 'SHOPEE' && identityApi.extractCatalogPair(platform, item)?.[0]));
    if ((evidence.status === 'not_found' && evidence.identityType === 'seller_sku') ||
        (evidence.status === 'found' && ['exact_title_fallback', 'skeleton_title_fallback'].includes(evidence.reason)) || catalogOnlyPair) {
      if (!sourcePair?.[0] || (!sourcePair?.[1] && !(platform === 'SHOPEE' && sourcePair?.[1] === ''))) return { status: 'unmatched', reason: 'manual_alias_catalog_pair_incomplete', evidence };
      // A title-only or catalog fallback must not bypass a confirmed alias (ticket 08).
      // An alias binds one row and one variant. The same row is accepted only when the PDF text is
      // exactly that row's name and variant; other text that reaches the row is refused. An alias for
      // another variant of the same product, or for another text pair, does not block this item.
      const sourceVariant = normalizeCatalogPart(sourcePair[1] || '');
      const aliasEntries = store.entries.filter(entry => entry.platform === platform && entry.manualSkuAliases?.length);
      const aliasCatalogEvidence = (evidence.status !== 'found')
        ? identityApi.resolveCatalog?.(index, platform, item)
        : evidence;
      const reachesAliasRow = entry => aliasCatalogEvidence?.status === 'found' && sameTarget(entry, aliasCatalogEvidence.candidate, platform);
      const exactRowText = aliasCatalogEvidence?.status === 'found' &&
        normalizeCatalogPart(identityApi.extractCatalogText?.(platform, item) || '') ===
          normalizeCatalogPart([aliasCatalogEvidence.candidate.productName, aliasCatalogEvidence.candidate.variantName].filter(Boolean).join(' '));
      // The full text of the alias row is that row only when the PDF Seller SKU is the one the alias was saved with
      // (empty for a text-only alias) and the registry title is still the one the alias was saved under.
      const titleMatches = entry => String(entry.manualSkuRegistryProductName || '').trim() === String(aliasCatalogEvidence?.candidate?.productName || '').trim();
      // B3: a truncated ("...") label of the alias row's OWN original product still matches that row
      // when its variant matches and the row title has not changed. Genuinely different baskets stay refused.
      const ownEllipsisRowText = !exactRowText && aliasCatalogEvidence?.status === 'found' &&
        aliasCatalogEvidence.reason === 'ellipsis_catalog_match' &&
        normalizeCatalogPart(sourcePair[1] || '') === normalizeCatalogPart(aliasCatalogEvidence.candidate.variantName || '') &&
        !contradictsLabel(item, (aliasEntries.find(entry => reachesAliasRow(entry) && titleMatches(entry)) || {}).shortName || '', platform, identityApi);
      const exactAliasRow = (exactRowText || ownEllipsisRowText)
        ? aliasEntries.find(entry => reachesAliasRow(entry) && titleMatches(entry) &&
            entry.manualSkuAliases.some(pair => normalizeSku(pair.sellerSku) === normalizeSku(sourceSku)))
        : null;
      if (exactAliasRow) {
        const rowSku = normalizeSku(aliasCatalogEvidence.candidate.sellerSku);
        const skuEntry = rowSku ? store.entries.find(entry => assignmentKey(entry) === JSON.stringify(['seller_sku', platform, rowSku])) : null;
        if (skuEntry && skuEntry.shortName !== exactAliasRow.shortName) {
          return {
            status: 'ambiguous',
            reason: 'registry_name_conflict_or_stale',
            evidence: aliasCatalogEvidence,
            conflictDetail: makeConflictDetail('registry_name_conflict_or_stale', {
              evidence: aliasCatalogEvidence,
              candidates: [
                { shortName: skuEntry.shortName, source: 'seller_sku', assignmentKey: assignmentKey(skuEntry) },
                { shortName: exactAliasRow.shortName, source: 'manual_alias', assignmentKey: assignmentKey(exactAliasRow) }
              ]
            })
          };
        }
        return {
          status: 'matched', reason: 'registry_catalog_exact_verified',
          identityType: aliasCatalogEvidence.identityType, sellerSku: normalizeSku(sourceSku) || null, evidence: aliasCatalogEvidence,
          assignment: { ...exactAliasRow },
          rule: { keyword: String(aliasCatalogEvidence.candidate.variantName || aliasCatalogEvidence.candidate.productName || '').trim(), shortName: exactAliasRow.shortName }
        };
      }
      // The alias row's registry title changed: the stored title must be confirmed again before it matches.
      if (aliasEntries.some(entry => reachesAliasRow(entry) && !titleMatches(entry))) {
        return {
          status: 'ambiguous',
          reason: 'registry_identity_changed',
          evidence: aliasCatalogEvidence,
          conflictDetail: makeConflictDetail('registry_identity_changed', {
            evidence: aliasCatalogEvidence,
            candidates: aliasEntries.filter(entry => reachesAliasRow(entry) && !titleMatches(entry)).map(entry => ({
              shortName: entry.shortName,
              source: 'manual_alias',
              assignmentKey: assignmentKey(entry)
            }))
          })
        };
      }
      if (aliasEntries.some(entry => reachesAliasRow(entry) ||
          entry.manualSkuAliases.some(pair =>
            (normalizeSku(sourceSku) && normalizeSku(pair.sellerSku) === normalizeSku(sourceSku)) ||
            (!normalizeSku(pair.sellerSku) && normalizeCatalogPart(pair.productText) === normalizeCatalogPart(sourcePair[0]) &&
              normalizeCatalogPart(pair.variantText) === sourceVariant)))) {
        return { status: 'unmatched', reason: 'manual_alias_catalog_pair_mismatch', evidence: aliasCatalogEvidence || evidence };
      }
    }
    if (evidence.status !== 'found') {
      return { status: 'unmatched', reason: evidence.reason || evidence.status, evidence };
    }

    let canonical = canonicalEvidence(index, platform, evidence);
    if (directAssignment && evidence.status === 'found' && evidence.reason === 'exact_title_fallback' &&
        directAssignment.productId === evidence.candidate.productId &&
        (!evidence.candidate.sellerSku || normalizeSku(evidence.sellerSku) === normalizeSku(evidence.candidate.sellerSku))) {
      canonical = { ...evidence, identityType: 'seller_sku', sellerSku: evidence.sellerSku };
    }

    const key = evidenceKey(platform, canonical);
    const assignment = prepared && prepared.source === assignments
      ? prepared.byKey.get(key)
      : store.entries.find(entry => assignmentKey(entry) === key);
    const catalogKey = evidenceKey(platform, { ...evidence, identityType: 'catalog_row' });
    const catalogAssignment = prepared && prepared.source === assignments
      ? prepared.byKey.get(catalogKey)
      : store.entries.find(entry => assignmentKey(entry) === catalogKey);
    if (canonical.identityType === 'seller_sku' && catalogAssignment &&
        (!assignment || catalogAssignment.shortName !== assignment.shortName)) {
      const candidates = [];
      if (assignment?.shortName) candidates.push({ shortName: assignment.shortName, source: 'seller_sku', assignmentKey: key });
      candidates.push({ shortName: catalogAssignment.shortName, source: 'catalog_row', assignmentKey: catalogKey });
      return {
        status: 'ambiguous',
        reason: 'registry_name_conflict_or_stale',
        evidence,
        conflictDetail: makeConflictDetail('registry_name_conflict_or_stale', { evidence, candidates })
      };
    }
    if (!assignment) {
      return { status: 'unmatched', reason: 'internal_name_not_assigned', evidence };
    }

    const candidate = evidence.candidate;
    const variantMatches = (assignment.identityType === 'seller_sku' && (assignment.variantName || null) === null)
      ? true
      : (assignment.variantName || null) === (candidate.variantName || null);

    if (assignment.productId !== candidate.productId ||
        (assignment.modelId || null) !== (candidate.modelId || null) ||
        (!(assignment.modelId || candidate.modelId) && !variantMatches)) {
      return {
        status: 'ambiguous',
        reason: 'registry_identity_changed',
        evidence,
        conflictDetail: makeConflictDetail('registry_identity_changed', {
          evidence,
          candidates: [{ shortName: assignment.shortName, source: assignment.identityType || 'registry', assignmentKey: assignmentKey(assignment) }]
        })
      };
    }

    // Legacy workspaces stored catalog titles in the internal-name field.
    // Quarantine at read time without deleting assignments or manual aliases.
    const title = String(candidate.productName || candidate.title || '').trim();
    const variant = String(candidate.variantName || '').trim();
    const compact = value => value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
    const seller = String(candidate.sellerSku || assignment.sellerSku || '').trim();
    if (platform === 'SHOPEE' && !assignment.manualSkuAliases?.length && !assignment.userConfirmed &&
        [title, seller, variant, title && variant && title + ' • ' + variant,
          seller && variant && seller + ' • ' + variant].some(value =>
          value && compact(value.slice(0, 150)) === compact(assignment.shortName))) {
      return { status: 'unmatched', reason: 'internal_name_not_assigned', evidence };
    }

    const keyword = normalizeSku(evidence.sellerSku) ||
      String(candidate.variantName || candidate.productName || evidence.catalogKey || '').trim();
    return {
      status: 'matched',
      reason: evidence.identityType === 'catalog_row'
        ? 'registry_catalog_exact_verified'
        : 'registry_exact_verified',
      identityType: evidence.identityType,
      sellerSku: normalizeSku(evidence.sellerSku) || null,
      evidence,
      assignment,
      rule: { keyword, shortName: assignment.shortName }
    };
  }

  function loadLocalAssignments(storage) {
    const raw = storage.getItem(LOCAL_ASSIGNMENTS_KEY);
    return raw === null ? newAssignments() : validateAssignments(JSON.parse(raw));
  }

  function saveLocalAssignments(storage, candidate) {
    const clean = validateAssignments(candidate);
    storage.setItem(LOCAL_ASSIGNMENTS_KEY, JSON.stringify(clean));
    return clean;
  }

  function removeManualSkuAlias(assignments, platform, targetAssignmentKey, aliasPair) {
    const store = validateAssignments(assignments);
    if (!PLATFORMS.has(platform) || !targetAssignmentKey || !aliasPair) return store;
    const targetAliasKey = aliasKey(platform, aliasPair);
    let changed = false;
    const nextEntries = store.entries.map(entry => {
      if (entry.platform !== platform || assignmentKey(entry) !== targetAssignmentKey) return entry;
      if (!Array.isArray(entry.manualSkuAliases) || entry.manualSkuAliases.length === 0) return entry;
      const remaining = entry.manualSkuAliases.filter(existing => aliasKey(platform, existing) !== targetAliasKey);
      if (remaining.length === entry.manualSkuAliases.length) return entry;
      changed = true;
      if (remaining.length === 0) {
        const cleaned = { ...entry };
        delete cleaned.manualSkuAliases;
        delete cleaned.manualSkuRegistryProductName;
        return cleaned;
      }
      return { ...entry, manualSkuAliases: remaining };
    });
    return changed ? validateAssignments({ ...store, version: 2, entries: nextEntries }) : store;
  }

  function splitManualSkuAliasesToLocal(assignments, registryStore, platform, targetAssignmentKey, idFactoryOrOptions) {
    const store = validateAssignments(assignments);
    const options = (idFactoryOrOptions && typeof idFactoryOrOptions === 'object') ? idFactoryOrOptions : {};
    const idFactory = typeof idFactoryOrOptions === 'function' ? idFactoryOrOptions : options.idFactory;
    const index = options.index || null;
    const identityApi = options.identityApi || null;
    if (!PLATFORMS.has(platform) || !targetAssignmentKey) {
      return { assignments: store, store: registryStore, createdCount: 0, reassignedCount: 0, skippedCount: 0 };
    }
    const target = store.entries.find(entry => entry.platform === platform && assignmentKey(entry) === targetAssignmentKey);
    if (!target || !Array.isArray(target.manualSkuAliases) || target.manualSkuAliases.length <= 1) {
      return { assignments: store, store: registryStore, createdCount: 0, reassignedCount: 0, skippedCount: 0 };
    }
    const [keepFirst, ...extras] = target.manualSkuAliases;
    const keptAliases = [keepFirst];
    const nextLocal = Array.isArray(registryStore?.localProducts) ? [...registryStore.localProducts] : [];
    const seenKeys = new Set(nextLocal.map(row => JSON.stringify([
      row.platform,
      normalizeSku(row.sellerSku),
      normalizeCatalogPart(row.productText),
      normalizeCatalogPart(row.variantText)
    ])));
    let nextEntries = store.entries.map(entry => entry);
    let createdCount = 0;
    let reassignedCount = 0;
    let skippedCount = 0;
    const makeId = typeof idFactory === 'function'
      ? idFactory
      : (idx) => `local-split-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
    extras.forEach((pair, idx) => {
      const productText = String(pair.productText || '').trim();
      const variantText = String(pair.variantText || '').trim();
      const sellerSku = String(pair.sellerSku || '').trim();
      if (!productText) return;

      // B2: check whether this extra alias already matches a Marketplace catalog row or duplicate SKU.
      if (index && identityApi && typeof identityApi.resolve === 'function') {
        const pairItem = {
          text: [productText, variantText].filter(Boolean).join(' '),
          catalogPair: [productText, variantText],
          ...(sellerSku ? { sellerSku } : {})
        };
        let evidence = identityApi.resolve(index, platform, pairItem);
        if (evidence.status !== 'found' && evidence.status !== 'ambiguous' && typeof identityApi.resolveCatalog === 'function') {
          const catalogEvidence = identityApi.resolveCatalog(index, platform, pairItem);
          if (catalogEvidence && (catalogEvidence.status === 'found' || catalogEvidence.status === 'ambiguous')) {
            evidence = catalogEvidence;
          }
        }
        if (evidence.status === 'ambiguous' || evidence.status === 'no_identity') {
          keptAliases.push(pair);
          skippedCount += 1;
          return;
        }
        if (evidence.status === 'found' && evidence.candidate) {
          if (sameTarget(target, evidence.candidate, platform)) {
            reassignedCount += 1;
            return;
          }
          const canonical = canonicalEvidence(index, platform, evidence);
          const rowKey = evidenceKey(platform, canonical);
          const existing = nextEntries.find(e => assignmentKey(e) === rowKey);
          if (existing) {
            if (existing.shortName === target.shortName) {
              reassignedCount += 1;
            } else {
              keptAliases.push(pair);
              skippedCount += 1;
            }
          } else {
            nextEntries.push(makeAssignment(platform, canonical, target.shortName));
            reassignedCount += 1;
          }
          return;
        }
      }

      const candidate = {
        id: makeId(idx),
        platform,
        productText,
        variantText,
        sellerSku,
        shortName: target.shortName
      };
      const key = JSON.stringify([
        candidate.platform,
        normalizeSku(candidate.sellerSku),
        normalizeCatalogPart(candidate.productText),
        normalizeCatalogPart(candidate.variantText)
      ]);
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      nextLocal.push(candidate);
      createdCount += 1;
    });
    nextEntries = nextEntries.map(entry =>
      entry.platform === platform && assignmentKey(entry) === targetAssignmentKey
        ? { ...entry, manualSkuAliases: keptAliases }
        : entry
    );
    return {
      assignments: validateAssignments({ ...store, version: 2, entries: nextEntries }),
      store: { ...registryStore, localProducts: nextLocal },
      createdCount,
      reassignedCount,
      skippedCount
    };
  }

  function removeAssignment(current, platform, targetAssignmentKey) {
    if (!PLATFORMS.has(platform)) throw new Error(`Unsupported platform: ${platform}`);
    const store = validateAssignments(current);
    const targetKey = String(targetAssignmentKey || '').trim();
    if (!targetKey) throw new Error('Assignment key is required');
    const nextEntries = store.entries.filter(entry => !(entry.platform === platform && assignmentKey(entry) === targetKey));
    if (nextEntries.length === store.entries.length) {
      throw new Error('Registry assignment entry not found');
    }
    return validateAssignments({ ...store, version: 2, entries: nextEntries });
  }

  return {
    SCHEMA,
    LOCAL_ASSIGNMENTS_KEY,
    newAssignments,
    validateAssignments,
    prepareAssignments,
    makeAssignment,
    upsertAssignment,
    removeAssignment,
    canonicalEvidence,
    saveConfirmedAssignment,
    upsertManualSkuAlias,
    removeManualSkuAlias,
    splitManualSkuAliasesToLocal,
    formatConflictReason,
    match,
    normalizeSku,
    normalizeMatchKey,
    assignmentKey,
    loadLocalAssignments,
    saveLocalAssignments
  };
});
