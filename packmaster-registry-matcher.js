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

  // Callers may retain this snapshot while the source assignment object is immutable.
  // The returned entries are validated copies and never alias the caller's array.
  function prepareAssignments(candidate) {
    const store = validateAssignments(candidate);
    const byKey = new Map(store.entries.map(entry => [assignmentKey(entry), entry]));
    return Object.freeze({ source: candidate, store, byKey });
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
    const replacement = existing?.manualSkuAliases?.length
      ? {
          ...assignment,
          manualSkuAliases: existing.manualSkuAliases,
          manualSkuRegistryProductName: existing.manualSkuRegistryProductName
        }
      : assignment;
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

    let next = upsertAssignment({ ...current, entries: syncedEntries }, platform, canonical, trimmed, { resolveConflict: true });
    next = validateAssignments({
      ...next,
      entries: next.entries.map(entry => {
        if (entry.platform === platform && (sameTarget(entry, candidateTarget, platform) || assignmentKey(entry) === catalogKey)) {
          return { ...entry, shortName: trimmed };
        }
        return entry;
      })
    });
    const extraSku = canonical.requestedSellerSku || evidence?.requestedSellerSku || evidence?.sellerSku;
    const normalizedExtraSku = normalizeSku(extraSku);
    if (normalizedExtraSku && (canonical.identityType === 'catalog_row' || normalizedExtraSku !== normalizeSku(canonical.sellerSku))) {
      const extraSkuRows = index?.[platform]?.sellerSkus?.get(normalizedExtraSku) || [];
      if (extraSkuRows.length === 1 && sameTarget(extraSkuRows[0], canonical.candidate, platform)) {
        next = upsertAssignment(next, platform, { ...canonical, identityType: 'seller_sku', sellerSku: extraSku }, trimmed, { resolveConflict: true });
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
    const incoming = { ...base, variantName: candidate.variantName, shortName: shortName.trim(), manualSkuAliases: samePair ? existingAliases : [...existingAliases, pair],
      manualSkuRegistryProductName: registryProductName };
    // A confirmed title is stored on every alias-bearing entry of this row, so none keeps the old title.
    const nextEntries = store.entries.filter(entry => entry !== base).map(entry => sameManualTarget(entry, candidate)
      ? { ...entry, shortName: shortName.trim(), ...(entry.manualSkuAliases?.length ? { manualSkuRegistryProductName: registryProductName } : {}) }
      : entry);
    nextEntries.push(incoming);
    return validateAssignments({ ...store, version: 2, entries: nextEntries });
  }

  function contradictsLabel(item, shortName) {
    const key = value => normalizeMatchKey(value).normalize('NFC').replace(/ํ้า|้ํา/g, '้ำ');
    const source = key(item.catalogPair?.[1] || item.text);
    const name = key(shortName);
    const different = patterns => {
      const left = patterns.filter(re => re.test(source));
      const right = patterns.filter(re => re.test(name));
      return left.length === 1 && right.length === 1 && left[0] !== right[0];
    };
    if (different([/ชมพู|เด้งชม/, /ม่วง/]) ||
        different([/WHITEMUSK/, /ENGLISHPEAR|กลิ่นENGLISH|ถุงมือENGLISH/, /ออริจินอล/, /JASMINE|มะลิ/, /LAVENDER|ลาเวนเดอร์/]) ||
        different([/ไม่มีน้ำหอม/, /(?<!ไม่)มีน้ำหอม/])) return true;
    // If the printed title and variant give different volumes, require human review.
    const litres = text => [...text.matchAll(/(\d+(?:\.\d+)?)(?:ลิตร|L(?![A-Z]))/g)].map(m => Number(m[1]));
    const volumes = new Set(litres(key(item.text)));
    if (volumes.size > 1 || (volumes.size && litres(name).some(v => !volumes.has(v)))) return true;
    const packs = text => {
      const values = [...text.matchAll(/(\d+)ห่อ(?:แถม(\d+))?/g)];
      return values.length === 1 ? Number(values[0][1]) + Number(values[0][2] || 0) : null;
    };
    // A variant can be just a scent. Use an explicit pack count in the
    // title only when the variant does not already specify its own size.
    const count = source.includes('ห่อ') ? packs(source) : packs(key(item.catalogPair?.[0] || ''));
    const shorthand = name.match(/^(?:เด้งม่วง|เด้งชม(?:พู)?|ม่วง|ชม(?:พู)?|HOYAVALUE)([1-9]\d*)$/);
    const expected = shorthand ? Number(shorthand[1]) : packs(name);
    return count !== null && expected !== null && count !== expected;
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
  function equivalentShopeeNames(item, current, legacy) {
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
      !contradictsLabel(item, legacy);
  }

  function match(index, platform, item, assignments, identityApi, prepared) {
    const current = matchExact(index, platform, item, assignments, identityApi, prepared);
    if (platform !== 'SHOPEE' || !item?.text || !identityApi?.resolve) return current;
    const conflict = reason => ({ status: 'ambiguous', reason, evidence: current.evidence });
    let selected = current;
    // Only retry an absent catalog key. Never override identity or assignment errors.
    if (item.legacyRowText && typeof item.legacyRowText === 'string' &&
        (current.reason === 'catalog_text_not_found' || current.status === 'matched') &&
        !identityApi.extractSellerSku?.(platform, item) && sameRowContent(item.legacyRowText, item.text)) {
      const legacy = matchExact(index, platform, { text: item.legacyRowText }, assignments, identityApi, prepared);
      if (legacy.status === 'ambiguous') return conflict('legacy_identity_conflict');
      if (legacy.status === 'matched' && ['local_product_exact_verified', 'registry_manual_alias_exact_verified'].includes(legacy.reason)) {
        if (current.status === 'matched') {
          if (!equivalentShopeeNames(item, current.rule.shortName, legacy.rule.shortName))
            return conflict('legacy_name_conflict');
        } else selected = { ...legacy, legacyRowMatch: true };
      }
    }
    return selected.status === 'matched' && contradictsLabel(item, selected.rule.shortName)
      ? conflict('label_name_conflict') : selected;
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
        return { status: 'ambiguous', reason: 'local_catalog_conflict', evidence };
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
        return { status: 'ambiguous', reason: 'duplicate_manual_sku_alias', evidence };
      }
      if (matchingAliases.length === 1) {
        const assignment = matchingAliases[0];
        const currentRows = index[platform]?.registryRows || [];
        const sameCurrentTarget = row => sameTarget(assignment, row, platform) &&
          (row.variantName || null) === (assignment.variantName || null) &&
          String(row.productName || '').trim() === assignment.manualSkuRegistryProductName;
        if (currentRows.filter(sameCurrentTarget).length !== 1) {
          return { status: 'ambiguous', reason: 'registry_identity_changed', evidence };
        }
        const matchedRow = currentRows.find(sameCurrentTarget);
        const rowSku = normalizeSku(matchedRow?.sellerSku);
        const hasConflictingEntry = store.entries.some(entry =>
          entry.platform === platform &&
          (sameTarget(entry, assignment, platform) || (rowSku && assignmentKey(entry) === JSON.stringify(['seller_sku', platform, rowSku]))) &&
          entry.shortName !== assignment.shortName
        );
        if (hasConflictingEntry) {
          return { status: 'ambiguous', reason: 'registry_name_conflict_or_stale', evidence };
        }
        return {
          status: 'matched',
          reason: 'registry_manual_alias_exact_verified',
          identityType: sourceSku ? 'manual_seller_sku_alias' : 'manual_catalog_alias',
          sellerSku: normalizeSku(sourceSku) || null,
          evidence,
          assignment: { ...assignment },
          rule: { keyword: normalizeSku(sourceSku) || sourcePair.join(' | '), shortName: assignment.shortName }
        };
      }
    }

    if (evidence.status === 'ambiguous') {
      return {
        status: 'ambiguous',
        reason: evidence.reason || 'duplicate_registry_identity',
        evidence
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
      const exactAliasRow = exactRowText
        ? aliasEntries.find(entry => reachesAliasRow(entry) && titleMatches(entry) &&
            entry.manualSkuAliases.some(pair => normalizeSku(pair.sellerSku) === normalizeSku(sourceSku)))
        : null;
      if (exactAliasRow) {
        const rowSku = normalizeSku(aliasCatalogEvidence.candidate.sellerSku);
        const skuEntry = rowSku ? store.entries.find(entry => assignmentKey(entry) === JSON.stringify(['seller_sku', platform, rowSku])) : null;
        if (skuEntry && skuEntry.shortName !== exactAliasRow.shortName) {
          return { status: 'ambiguous', reason: 'registry_name_conflict_or_stale', evidence: aliasCatalogEvidence };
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
        return { status: 'ambiguous', reason: 'registry_identity_changed', evidence: aliasCatalogEvidence };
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
      return { status: 'ambiguous', reason: 'registry_name_conflict_or_stale', evidence };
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
      return { status: 'ambiguous', reason: 'registry_identity_changed', evidence };
    }

    // Legacy workspaces stored catalog titles in the internal-name field.
    // Quarantine at read time without deleting assignments or manual aliases.
    const title = String(candidate.productName || candidate.title || '').trim();
    const variant = String(candidate.variantName || '').trim();
    const compact = value => value.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
    const seller = String(candidate.sellerSku || assignment.sellerSku || '').trim();
    if (platform === 'SHOPEE' && !assignment.manualSkuAliases?.length &&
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

  return {
    SCHEMA,
    LOCAL_ASSIGNMENTS_KEY,
    newAssignments,
    validateAssignments,
    prepareAssignments,
    makeAssignment,
    upsertAssignment,
    canonicalEvidence,
    saveConfirmedAssignment,
    upsertManualSkuAlias,
    match,
    normalizeSku,
    normalizeMatchKey,
    assignmentKey,
    loadLocalAssignments,
    saveLocalAssignments
  };
});
