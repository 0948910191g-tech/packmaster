(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PackMasterSkuMatcher = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const normalizeRuleKeyword = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

  const normalizeMatchText = (str) => String(str || '').toLowerCase()
      .replace(/[\u200B-\u200F\uFEFF\xA0]/g, ' ')
      .replace(/[\uF700-\uF71A]/g, '')
      .replace(/\u0E33/g, 'า')
      .replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '')
      .replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\bbb\b/g, 'baby');

  const COMMON_MATCH_TERMS = new Set(['baby', 'wipes', 'wipe', 'ทชชเปยก', 'ผาเปยก']);
  const BRAND_CONCEPTS = {
    HOYA: ['hoya', 'โฮย่า'],
    HAKU: ['haku', 'ฮากุ'],
    EXCARE: ['excare', 'เอ็กซ์แคร์'],
    NONO: ['nono', 'นอนโน่'],
    SOULSI: ['soulsi', 'โซลซี่']
  };
  const BRAND_MATCH_TERMS = new Set(
    Object.values(BRAND_CONCEPTS).flat().map(alias => normalizeMatchText(alias)).filter(Boolean)
  );
  const RULE_UNIT_TOKENS = new Set(['หอ', 'แพค', 'pack', 'packs', 'ลัง', 'case', 'x', 'ชน', 'ชิ้น', 'แผน']);
  const VARIANT_CONCEPTS = {
    VALUE_PACK: ['value pack', 'valuepack', 'แวลู', 'แวล'],
    PLUS: ['plus', 'พลส', 'พลัส'],
    COOLING: ['cooling', 'คูลลิง', 'คูลลิ่ง', 'สูตรเย็น', 'เย็นติดแอร', 'ติดแอร'],
    EXTRA: ['extra', 'เอ็กซตรา', 'เอกซตรา', 'เอ็กซ์ตร้า'],
    MENTHOL: ['menthol', 'เมนทอล'],
    LAVENDER: ['lavender', 'ลาเวนเดอร'],
    JASMINE: ['jasmine', 'มะลิ'],
    MIX: ['mix', 'คละ'],
    PURPLE: ['สีม่วง', 'เด้งม่วง'],
    PINK: ['สีชมพู', 'ชมพู', 'เด้งชม'],
    NONO: ['nono'],
    ALCOHOL: ['alcohol', 'alc', 'แอลกอฮอล']
  };
  const HARD_VARIANT_CONCEPTS = new Set(['VALUE_PACK', 'PLUS', 'EXTRA', 'MENTHOL', 'LAVENDER', 'JASMINE', 'MIX']);
  const STRUCTURED_COLOR_CONCEPTS = new Set(['PURPLE', 'PINK']);

  const getVariantConcepts = (value) => {
    const text = normalizeMatchText(value);
    const concepts = new Set();
    Object.entries(VARIANT_CONCEPTS).forEach(([concept, aliases]) => {
      if (aliases.some(alias => text.includes(normalizeMatchText(alias)))) concepts.add(concept);
    });
    return concepts;
  };

  const extractPackTokens = (value) => {
    const text = normalizeMatchText(value);
    const tokens = new Set();
    const regex = /(\d{1,3})\s*(หอ|แพค|packs?|ลัง|case)/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
      const unit = /ลัง|case/.test(match[2]) ? 'case' : 'pack';
      tokens.add(`${parseInt(match[1], 10)}:${unit}`);
    }
    return tokens;
  };

  const extractSheetNumbers = (value) => {
    const text = normalizeMatchText(value);
    const numbers = new Set();
    const regex = /(\d{1,3})\s*(แผน|sheets?)/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
      const amount = parseInt(match[1], 10);
      if (Number.isFinite(amount)) numbers.add(amount);
    }
    return numbers;
  };

  const tokenMatchesSearch = (token, searchArea) => {
    if (!token) return false;
    if (/^\d{1,4}$/.test(token)) {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|\\D)${escaped}(?!\\d)`).test(searchArea);
    }
    if (/^[a-z0-9]+$/.test(token)) {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^a-z0-9])${escaped}(?![a-z0-9])`).test(searchArea);
    }
    return searchArea.includes(token);
  };

  const getBrandConcepts = (value) => {
    const text = normalizeMatchText(value);
    const brands = new Set();
    Object.entries(BRAND_CONCEPTS).forEach(([brand, aliases]) => {
      if (aliases.some(alias => tokenMatchesSearch(normalizeMatchText(alias), text))) brands.add(brand);
    });
    return brands;
  };

  const extractRulePackNumbers = (value) => {
    const clean = normalizeMatchText(value);
    const explicit = extractPackTokens(clean);
    if (explicit.size > 0) {
      return new Set([...explicit].map(token => parseInt(token.split(':')[0], 10)).filter(Number.isFinite));
    }
    const trailing = clean.match(/(?:^|\s)(\d{1,3})\s*$/);
    return trailing ? new Set([parseInt(trailing[1], 10)]) : new Set();
  };

  const extractTextPackNumbers = (value) => new Set(
    [...extractPackTokens(value)].map(token => parseInt(token.split(':')[0], 10)).filter(Number.isFinite)
  );

  const extractBundleSignature = (value) => {
    const compact = normalizeMatchText(value).replace(/\s+/g, '');
    const match = compact.match(/(\d{1,3})(?:แถม|free)(?:เล็ก|ใหญ่)?(\d{1,3})/i);
    return match ? `${parseInt(match[1], 10)}+${parseInt(match[2], 10)}` : null;
  };

  const bundleCompatible = (ruleText, searchText) => {
    const ruleBundle = extractBundleSignature(ruleText);
    const textBundle = extractBundleSignature(searchText);
    if (textBundle) return ruleBundle === textBundle;
    return !ruleBundle;
  };

  const scoreSkuRule = (rule, textToSearch, allRules = [], options = {}) => {
    const searchArea = normalizeMatchText(textToSearch);
    const cleanKw = normalizeMatchText(rule && rule.keyword);
    if (!searchArea || !cleanKw) return { rule, score: -Infinity, hardConflict: true, reason: 'empty' };

    let score = 0;
    let hardConflict = false;
    const reasons = [];
    const ruleTokens = cleanKw.split(' ').filter(Boolean);
    const matchedTokens = ruleTokens.filter(token => tokenMatchesSearch(token, searchArea));
    const coverage = ruleTokens.length ? matchedTokens.length / ruleTokens.length : 0;
    const textConcepts = getVariantConcepts(searchArea);
    const ruleConcepts = getVariantConcepts(cleanKw);
    if (options && options.includeOutputVariantConcepts) {
      getVariantConcepts(rule && rule.shortName).forEach(concept => ruleConcepts.add(concept));
    }
    const textBrands = getBrandConcepts(searchArea);
    const ruleBrands = getBrandConcepts(cleanKw);
    const sharedBrand = [...ruleBrands].some(brand => textBrands.has(brand));
    const hasBrandIdentity = ruleBrands.size > 0 && textBrands.size > 0 && sharedBrand;
    const textBundle = extractBundleSignature(searchArea);
    const ruleBundle = extractBundleSignature(cleanKw);

    if (ruleBrands.size > 0 && textBrands.size > 0 && !sharedBrand) {
      score -= 320;
      hardConflict = true;
      reasons.push('brand-conflict');
    }

    if (options && options.includeOutputVariantConcepts) {
      const textColors = [...STRUCTURED_COLOR_CONCEPTS].filter(concept => textConcepts.has(concept));
      const ruleColors = [...STRUCTURED_COLOR_CONCEPTS].filter(concept => ruleConcepts.has(concept));
      if (textColors.length > 0 && ruleColors.length > 0 && !ruleColors.some(concept => textConcepts.has(concept))) {
        score -= 240;
        hardConflict = true;
        reasons.push('seller-color-conflict');
      }
    }

    if (textBundle || ruleBundle) {
      if (textBundle && ruleBundle === textBundle) {
        score += 180;
        reasons.push(`bundle:${textBundle}`);
      } else {
        score -= 240;
        hardConflict = true;
        reasons.push(textBundle ? 'bundle-mismatch' : 'missing-bundle');
      }
    }

    if (searchArea.includes(cleanKw)) {
      score += 140;
      reasons.push('exact');
    }
    if (coverage === 1) {
      score += 70;
      reasons.push('all-terms');
    } else if (coverage >= 0.75) {
      score += 25;
      reasons.push('partial-terms');
    }

    const specificTokens = ruleTokens.filter(token =>
      !/^\d{1,4}$/.test(token) &&
      !COMMON_MATCH_TERMS.has(token) &&
      !BRAND_MATCH_TERMS.has(token) &&
      !RULE_UNIT_TOKENS.has(token)
    );
    const matchedSpecific = specificTokens.filter(token => tokenMatchesSearch(token, searchArea));
    const hasConceptIdentity = [...ruleConcepts].some(concept => textConcepts.has(concept));
    if (specificTokens.length > 0 && matchedSpecific.length === 0 && !hasConceptIdentity) {
      score -= 220;
      hardConflict = true;
      reasons.push('identity-miss');
    }

    matchedTokens.forEach(token => {
      if (COMMON_MATCH_TERMS.has(token)) {
        score += 4;
        return;
      }
      if (/^\d{1,4}$/.test(token)) {
        score += 8;
        return;
      }
      const frequency = (Array.isArray(allRules) ? allRules : []).filter(candidate =>
        tokenMatchesSearch(token, normalizeMatchText(candidate && candidate.keyword))
      ).length;
      score += frequency <= 1 ? 18 : 9;
    });

    const textPackNumbers = extractTextPackNumbers(searchArea);
    const textSheetNumbers = extractSheetNumbers(searchArea);
    const rulePackNumbers = extractRulePackNumbers(cleanKw);
    let hasPackIdentity = false;
    if (rulePackNumbers.size > 0 && textPackNumbers.size > 0) {
      const packMatch = [...rulePackNumbers].some(number => textPackNumbers.has(number));
      if (packMatch) {
        hasPackIdentity = true;
        score += 50;
        reasons.push('pack');
      } else {
        score -= 200;
        hardConflict = true;
        reasons.push('pack-conflict');
      }
    } else if (rulePackNumbers.size > 0 && [...rulePackNumbers].some(number => textSheetNumbers.has(number))) {
      score -= 220;
      hardConflict = true;
      reasons.push('pack-vs-sheet-conflict');
    }

    ruleConcepts.forEach(concept => {
      if (textConcepts.has(concept)) {
        score += 40;
        reasons.push(`concept:${concept}`);
      } else {
        score -= HARD_VARIANT_CONCEPTS.has(concept) ? 160 : 35;
        if (HARD_VARIANT_CONCEPTS.has(concept)) hardConflict = true;
        reasons.push(`missing:${concept}`);
      }
    });

    HARD_VARIANT_CONCEPTS.forEach(concept => {
      if (textConcepts.has(concept) && !ruleConcepts.has(concept)) {
        score -= 200;
        hardConflict = true;
        reasons.push(`unexpected:${concept}`);
      }
    });

    const coolingFamilyConcepts = new Set(['MENTHOL', 'LAVENDER', 'JASMINE', 'EXTRA', 'MIX']);
    if (textConcepts.has('COOLING') && !ruleConcepts.has('COOLING') &&
        ![...ruleConcepts].some(concept => coolingFamilyConcepts.has(concept)) &&
        ruleTokens.includes('haku')) {
      score -= 180;
      hardConflict = true;
      reasons.push('cooling-generic-conflict');
    }

    const numericRuleTokens = ruleTokens.filter(token => /^\d{1,4}$/.test(token));
    if (numericRuleTokens.some(token => tokenMatchesSearch(token, searchArea)) &&
        [...ruleConcepts].every(concept => textConcepts.has(concept))) {
      score += 20;
      reasons.push('concept-number');
    }

    const hasCommonFamilyIdentity = matchedTokens.some(token => token === 'baby');
    const strongIdentity = Boolean(
      (textBundle && ruleBundle === textBundle) ||
      hasConceptIdentity ||
      matchedSpecific.length > 0 ||
      (hasBrandIdentity && hasCommonFamilyIdentity && hasPackIdentity)
    );

    return { rule, score, hardConflict, strongIdentity, reason: reasons.join(',') || 'weak' };
  };

  const normalizeOutputIdentity = (value) => normalizeMatchText(value).replace(/\s+/g, '');

  const getStructuredMarketplaceIdentity = (textToSearch) => {
    const raw = String(textToSearch || '');
    if (!raw.includes('|')) return '';

    const parts = raw.split('|').map(part => part.trim()).filter(Boolean);
    if (parts.length < 2) return '';

    const productText = parts[0];
    const identityParts = parts.slice(1);
    const productConcepts = getVariantConcepts(productText);
    const productPackTokens = extractPackTokens(productText);
    const bundleSignature = extractBundleSignature(productText);
    const identityBrands = getBrandConcepts(identityParts.join(' '));
    const productBrands = getBrandConcepts(productText);
    const structuredParts = [...identityParts];

    if (identityBrands.size === 0) {
      productBrands.forEach(brand => {
        const aliases = BRAND_CONCEPTS[brand];
        if (Array.isArray(aliases) && aliases[0]) structuredParts.push(aliases[0]);
      });
    }

    productPackTokens.forEach(token => {
      const [amount, unit] = token.split(':');
      if (!amount) return;
      structuredParts.push(`${amount} ${unit === 'case' ? 'ลัง' : 'ห่อ'}`);
    });

    productConcepts.forEach(concept => {
      const aliases = VARIANT_CONCEPTS[concept];
      if (Array.isArray(aliases) && aliases[0]) structuredParts.push(aliases[0]);
    });

    if (bundleSignature) {
      const [left, right] = bundleSignature.split('+');
      if (left && right) structuredParts.push(`${left}แถม${right}`);
    }

    return structuredParts.join(' ').trim();
  };

  const getConfidentStructuredMatch = (textToSearch, rules) => {
    const structuredIdentity = getStructuredMarketplaceIdentity(textToSearch);
    if (!structuredIdentity) return null;

    const candidates = (Array.isArray(rules) ? rules : [])
      .map(rule => scoreSkuRule(rule, structuredIdentity, rules, { includeOutputVariantConcepts: true }))
      .filter(candidate => Number.isFinite(candidate.score))
      .sort((a, b) => b.score - a.score);
    if (candidates.length === 0) return null;

    const best = candidates[0];
    const runnerUp = candidates[1] || null;
    const runnerUpScore = runnerUp ? runnerUp.score : -Infinity;
    if (best.hardConflict || !best.strongIdentity || best.score < 120) return null;

    if (runnerUp && !runnerUp.hardConflict &&
        normalizeOutputIdentity(runnerUp.rule && runnerUp.rule.shortName) !== normalizeOutputIdentity(best.rule && best.rule.shortName) &&
        best.score - runnerUp.score < 20) {
      return { status: 'ambiguous', rule: null, score: best.score, runnerUpScore, reason: 'structured-score-gap' };
    }

    return {
      status: 'matched',
      rule: best.rule,
      score: best.score,
      runnerUpScore,
      reason: `structured-field-identity:${best.reason}`
    };
  };

  const matchSkuRule = (textToSearch, rules) => {
    const searchArea = normalizeMatchText(textToSearch);
    const normalizedRules = (Array.isArray(rules) ? rules : [])
      .map(rule => ({ rule, cleanKw: normalizeMatchText(rule && rule.keyword) }))
      .filter(entry => entry.cleanKw);

    const exactMatches = normalizedRules
      .filter(entry => searchArea.includes(entry.cleanKw) && bundleCompatible(entry.cleanKw, searchArea))
      .sort((a, b) => b.cleanKw.length - a.cleanKw.length);

    if (exactMatches.length > 0) {
      const longestLength = exactMatches[0].cleanKw.length;
      const longest = exactMatches.filter(entry => entry.cleanKw.length === longestLength);
      const outputs = new Set(longest.map(entry => normalizeOutputIdentity(entry.rule && entry.rule.shortName)));
      if (outputs.size > 1) {
        return { status: 'ambiguous', rule: null, score: 1000, runnerUpScore: 1000, reason: 'exact-conflict' };
      }

      const exactRule = longest[0].rule;
      const structuredMatch = getConfidentStructuredMatch(textToSearch, rules);
      if (structuredMatch && structuredMatch.status === 'ambiguous') return structuredMatch;
      if (structuredMatch && structuredMatch.status === 'matched' &&
          normalizeOutputIdentity(structuredMatch.rule && structuredMatch.rule.shortName) !== normalizeOutputIdentity(exactRule && exactRule.shortName)) {
        return structuredMatch;
      }

      const structuredIdentity = getStructuredMarketplaceIdentity(textToSearch);
      const exactSafetyText = structuredIdentity || textToSearch;
      const exactSafetyScore = scoreSkuRule(
        exactRule,
        exactSafetyText,
        rules,
        { includeOutputVariantConcepts: true }
      );
      if (exactSafetyScore.hardConflict) {
        const failClosedToUnmatched = /brand-conflict|pack-vs-sheet-conflict/.test(exactSafetyScore.reason);
        return {
          status: failClosedToUnmatched ? 'unmatched' : 'ambiguous',
          rule: null,
          score: exactSafetyScore.score,
          runnerUpScore: structuredMatch ? structuredMatch.runnerUpScore : 0,
          reason: 'structured-exact-conflict:' + exactSafetyScore.reason
        };
      }
      if (!exactSafetyScore.strongIdentity) {
        return {
          status: 'unmatched',
          rule: null,
          score: exactSafetyScore.score,
          runnerUpScore: structuredMatch ? structuredMatch.runnerUpScore : 0,
          reason: 'exact-weak-identity:' + exactSafetyScore.reason
        };
      }

      return { status: 'matched', rule: exactRule, score: 1000, runnerUpScore: 0, reason: 'exact-longest' };
    }

    const candidates = normalizedRules
      .map(entry => scoreSkuRule(entry.rule, textToSearch, rules))
      .filter(candidate => Number.isFinite(candidate.score))
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) {
      return { status: 'unmatched', rule: null, score: 0, runnerUpScore: 0, reason: 'no-rules' };
    }

    const best = candidates[0];
    const runnerUp = candidates[1] || null;
    const runnerUpScore = runnerUp ? runnerUp.score : -Infinity;

    if (best.hardConflict || !best.strongIdentity || best.score < 80) {
      const reason = !best.hardConflict && !best.strongIdentity ? `weak-identity:${best.reason}` : best.reason;
      return { status: 'unmatched', rule: null, score: best.score, runnerUpScore, reason };
    }

    if (runnerUp && !runnerUp.hardConflict &&
        normalizeOutputIdentity(runnerUp.rule && runnerUp.rule.shortName) !== normalizeOutputIdentity(best.rule && best.rule.shortName) &&
        best.score - runnerUp.score < 20) {
      return { status: 'ambiguous', rule: null, score: best.score, runnerUpScore, reason: 'score-gap' };
    }

    return { status: 'matched', rule: best.rule, score: best.score, runnerUpScore, reason: best.reason };
  };

  const sanitizeSkuRule = (rule, fallbackId) => {
    if (!rule || typeof rule !== 'object') return null;
    if (typeof rule.keyword !== 'string' || typeof rule.shortName !== 'string') return null;

    const keyword = rule.keyword.trim();
    const shortName = rule.shortName.trim();
    if (!keyword || !shortName) return null;

    return { id: rule.id ?? fallbackId, keyword, shortName };
  };

  const getAggregatedShortName = (baseName, qty, sourceKeyword = '') => {
    const cleanBaseName = String(baseName || '').trim().replace(/\u00A0/g, ' ');
    const normalizedQty = Math.max(1, parseInt(qty, 10) || 1);
    if (normalizedQty <= 1) return cleanBaseName;
    // Specifications describe one unit. Keep the order multiplier separate.
    if (/\d\s*(?:ซอง|ห่อ|ชิ้น|แผ่น)\s*\/\s*\d+\s*(?:แผ่น|ชิ้น|ซอง|ห่อ)|\d\s*(?:%|ml|kg|g|l|มล\.?|ลิตร|กรัม|กก\.?)\s*$|\d\.\d+\s*$/i.test(cleanBaseName)) {
      return cleanBaseName + ' ×' + normalizedQty;
    }

    const numberMatches = Array.from(cleanBaseName.matchAll(/\d+/g));
    if (numberMatches.length === 0) return cleanBaseName;

    const isModelTarget = (match) => {
      const before = cleanBaseName.substring(0, match.index);
      return /(?:^|[\s/_-])(?:hoya|v|gen|air|pro|max|mini|plus|model|ver|version|type|ซีรีส์|รุ่น)[\s/_-]*$/i.test(before) || /[a-zA-Z]+$/.test(before);
    };

    const namedSet = cleanBaseName.match(/(?:ใหญ่(\d+)เล็ก(\d+)|เล็ก(\d+)ใหญ่(\d+))$/);
    const bundleSignature = extractBundleSignature(sourceKeyword) || extractBundleSignature(cleanBaseName) ||
      (namedSet && namedSet.slice(1).filter(Boolean).join('+'));
    if (bundleSignature) {
      const componentQtys = bundleSignature.split('+').map(value => parseInt(value, 10)).filter(Number.isFinite);
      if (componentQtys.length > 0 && numberMatches.length >= componentQtys.length) {
        const targets = numberMatches.slice(-componentQtys.length);
        const aligned = targets.every((match, index) => parseInt(match[0], 10) === componentQtys[index]);
        if (aligned) {
          let result = cleanBaseName;
          for (let index = targets.length - 1; index >= 0; index--) {
            const target = targets[index];
            const replacement = String(componentQtys[index] * normalizedQty);
            result = `${result.substring(0, target.index)}${replacement}${result.substring(target.index + target[0].length)}`;
          }
          return result;
        }
      }
    }

    const words = cleanBaseName.split(/\s+/);
    const isModelWord = (w) => /^(?:hoya|v|gen|air|pro|max|mini|plus|model|ver|version|type|ซีรีส์|รุ่น)\s*\d+$/i.test(w) || /^[a-zA-Z]+\d+$/i.test(w);

    if (words.length >= 2 && words.every(w => /^[^\d\s]+\d+$/.test(w) && !isModelWord(w))) {
      return words.map(w => {
        const match = w.match(/^([^\d\s]+)(\d+)$/);
        return `${match[1]}${parseInt(match[2], 10) * normalizedQty}`;
      }).join(' ');
    }

    const isModelPair = (w1) => /(?:^|[\s/_-])(?:hoya|v|gen|air|pro|max|mini|plus|model|ver|version|type|ซีรีส์|รุ่น)$/i.test(w1);
    if (words.length >= 4 && words.length % 2 === 0 && words.every((w, i) => i % 2 === 0 ? /^[^\d\s]+$/.test(w) : /^\d+$/.test(w))) {
      let hasModel = false;
      for (let i = 0; i < words.length; i += 2) {
        if (isModelPair(words[i])) hasModel = true;
      }
      if (!hasModel) {
        const result = [];
        for (let i = 0; i < words.length; i += 2) {
          result.push(`${words[i]} ${parseInt(words[i + 1], 10) * normalizedQty}`);
        }
        return result.join(' ');
      }
    }

    const qtyMatches = numberMatches.filter(m => !isModelTarget(m));
    if (qtyMatches.length === 0) return cleanBaseName;

    const target = qtyMatches[qtyMatches.length - 1];
    const perItemQty = parseInt(target[0], 10);
    if (!Number.isFinite(perItemQty)) return cleanBaseName;

    const aggregatedQty = perItemQty * normalizedQty;
    return `${cleanBaseName.substring(0, target.index)}${aggregatedQty}${cleanBaseName.substring(target.index + target[0].length)}`;
  };

  return {
    normalizeRuleKeyword,
    normalizeMatchText,
    getVariantConcepts,
    extractPackTokens,
    extractSheetNumbers,
    tokenMatchesSearch,
    getBrandConcepts,
    extractRulePackNumbers,
    extractTextPackNumbers,
    extractBundleSignature,
    bundleCompatible,
    scoreSkuRule,
    normalizeOutputIdentity,
    getStructuredMarketplaceIdentity,
    getConfidentStructuredMatch,
    matchSkuRule,
    sanitizeSkuRule,
    getAggregatedShortName
  };
});
