(function (root, factory) {
  const skuNormalization = typeof module !== 'undefined' && module.exports
    ? require('./packmaster-sku-normalization.js')
    : root.PackMasterSkuNormalization;
  const skuMatcher = typeof module !== 'undefined' && module.exports
    ? require('./packmaster-sku-matcher.js')
    : root.PackMasterSkuMatcher;
  const api = factory({ skuNormalization, skuMatcher });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PackMasterPdfParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';

  const skuNormalization = deps && deps.skuNormalization;
  const skuMatcher = deps && deps.skuMatcher;
  if (!skuNormalization || typeof skuNormalization.cleanPdfSellerSku !== 'function') {
    throw new Error('PackMasterSkuNormalization module with cleanPdfSellerSku is required');
  }
  if (!skuMatcher || typeof skuMatcher.normalizeMatchText !== 'function') {
    throw new Error('PackMasterSkuMatcher module with normalizeMatchText is required');
  }

  const { cleanPdfSellerSku } = skuNormalization;
  const { normalizeMatchText } = skuMatcher;

  const parseExplicitTotalQty = (fullText, platform) => {
    const text = String(fullText || '');
    if (platform === 'TIKTOK') {
      const match = text.match(/Qty\s*Total\s*:\s*(\d{1,4})/i);
      return match ? parseInt(match[1], 10) : null;
    }
    const shopeeFooter = text.match(/Shopee\s*Order\s*No\.?\s*[A-Z0-9]+\s+(\d{1,4})\s*$/i);
    return shopeeFooter ? parseInt(shopeeFooter[1], 10) : null;
  };

  const toPositionedPdfItems = (textContent) => (textContent && Array.isArray(textContent.items) ? textContent.items : [])
    .map((item, index) => ({
      text: String(item && item.str || '').trim(),
      x: Number(item && item.transform && item.transform[4]) || 0,
      y: Number(item && item.transform && item.transform[5]) || 0,
      index
    }))
    .filter(item => item.text);

  const parseTikTokPositionedItems = (rawItems, declaredTotalQty = null) => {
    const entries = (Array.isArray(rawItems) ? rawItems : []).map((item, index) => ({
      text: String(item && (item.text ?? item.str) || '').trim(),
      x: Number(item && (item.x ?? (item.transform && item.transform[4]))) || 0,
      y: Number(item && (item.y ?? (item.transform && item.transform[5]))) || 0,
      index: Number.isFinite(item && item.index) ? item.index : index
    })).filter(item => item.text);

    const hasTableSignal = normalizeMatchText(entries.map(item => item.text).join(' ')).includes('product name');
    const qtyHeaders = entries.filter(item => normalizeMatchText(item.text) === 'qty');
    let header = null;

    for (const qtyHeader of qtyHeaders) {
      const sameLine = entries.filter(item => Math.abs(item.y - qtyHeader.y) <= 5);
      const lineText = normalizeMatchText(sameLine.map(item => item.text).join(' '));
      const sellerHeader = sameLine.find(item => normalizeMatchText(item.text).includes('seller'));
      const skuHeaders = sameLine
        .filter(item => /(^|\s)sku($|\s)/.test(normalizeMatchText(item.text)))
        .sort((a, b) => a.x - b.x);
      const firstSkuHeader = sellerHeader
        ? (skuHeaders.find(item => item.x < sellerHeader.x - 1) || skuHeaders[0])
        : skuHeaders[0];

      if (lineText.includes('product name') && firstSkuHeader && sellerHeader && qtyHeader.x > sellerHeader.x) {
        header = {
          y: qtyHeader.y,
          qtyX: qtyHeader.x,
          firstSkuX: firstSkuHeader.x,
          sellerX: sellerHeader.x
        };
        break;
      }
    }

    if (!header) {
      return { items: [], declaredTotalQty, parserWarning: hasTableSignal, reason: hasTableSignal ? 'header-not-found' : 'no-table' };
    }

    const qtyMarkers = entries.filter(item =>
      /^\d{1,4}$/.test(item.text) && Math.abs(item.x - header.qtyX) <= 14 && Math.abs(item.y - header.y) > 5
    );
    if (qtyMarkers.length === 0) {
      return { items: [], declaredTotalQty, parserWarning: true, reason: 'qty-column-empty' };
    }

    const nearest = [...qtyMarkers].sort((a, b) => Math.abs(a.y - header.y) - Math.abs(b.y - header.y))[0];
    const direction = Math.sign(nearest.y - header.y) || 1;
    const distance = item => (item.y - header.y) * direction;
    const markers = qtyMarkers
      .filter(item => distance(item) > 4)
      .sort((a, b) => distance(a) - distance(b));

    const items = [];
    let parserWarning = false;
    markers.forEach((marker, markerIndex) => {
      const currentDistance = distance(marker);
      const previousDistance = markerIndex > 0 ? distance(markers[markerIndex - 1]) : 4;
      const nextDistance = markerIndex < markers.length - 1 ? distance(markers[markerIndex + 1]) : Infinity;
      const lower = markerIndex === 0 ? 4 : (previousDistance + currentDistance) / 2;
      const upper = Number.isFinite(nextDistance) ? (currentDistance + nextDistance) / 2 : Infinity;

      const rowEntries = entries.filter(item => {
        const d = distance(item);
        return d >= lower && d < upper && item.index !== marker.index;
      });
      const productParts = rowEntries.filter(item => item.x < header.firstSkuX - 2).sort((a, b) => a.index - b.index);
      const skuParts = rowEntries.filter(item => item.x >= header.firstSkuX - 2 && item.x < header.sellerX - 2).sort((a, b) => a.index - b.index);
      const sellerParts = rowEntries.filter(item => item.x >= header.sellerX - 2 && item.x < header.qtyX - 5).sort((a, b) => a.index - b.index);
      const productText = productParts.map(item => item.text).join(' ').trim();
      const skuText = skuParts.map(item => item.text).join(' ').trim();
      const sellerText = cleanPdfSellerSku(
        sellerParts.map(item => item.text).join(' '));
      const text = [productText, skuText, sellerText].filter(Boolean).join(' | ');
      const qty = parseInt(marker.text, 10);

      if (!text || !Number.isFinite(qty) || qty < 1) {
        parserWarning = true;
        return;
      }
      items.push({ text, qty, ...(sellerText ? { sellerSku: sellerText } : {}) });
    });

    if (items.length !== markers.length) parserWarning = true;
    return { items, declaredTotalQty, parserWarning, reason: parserWarning ? 'partial-row-parse' : 'positioned-columns' };
  };

  const parseShopeePositionedItems = (rawItems, declaredTotalQty = null) => {
    const entries = (Array.isArray(rawItems) ? rawItems : []).map((item, index) => ({
      text: String(item && (item.text ?? item.str) || '').trim(),
      x: Number(item && (item.x ?? (item.transform && item.transform[4]))) || 0,
      y: Number(item && (item.y ?? (item.transform && item.transform[5]))) || 0,
      index: Number.isFinite(item && item.index) ? item.index : index
    })).filter(item => item.text);

    const hashHeaders = entries.filter(item => item.text.trim() === '#');
    let header = null;

    for (const hashHeader of hashHeaders) {
      const sameLine = entries.filter(item => Math.abs(item.y - hashHeader.y) <= 6).sort((a, b) => a.x - b.x);
      const lineText = normalizeMatchText(sameLine.map(item => item.text).join(' '));
      if (!lineText.includes('ชอสนคา') || !lineText.includes('จานวน')) continue;

      const nonHash = sameLine.filter(item => item.index !== hashHeader.index);
      const productHeader = nonHash.find(item => normalizeMatchText(item.text).includes('ชอสนคา')) || nonHash[0];
      const qtyHeader = [...nonHash].reverse().find(item => normalizeMatchText(item.text).includes('จานวน')) || nonHash[nonHash.length - 1];
      if (!productHeader || !qtyHeader || qtyHeader.x <= productHeader.x) continue;
      const variantHeader = nonHash.find(item =>
        item.x > productHeader.x && item.x < qtyHeader.x &&
        normalizeMatchText(item.text).includes('ตวเลอกสนคา')
      );

      header = {
        y: hashHeader.y,
        rowX: hashHeader.x,
        productX: productHeader.x,
        variantX: variantHeader?.x,
        qtyX: qtyHeader.x
      };
      break;
    }

    const hasTableSignal = entries.some(item => item.text.trim() === '#') &&
      normalizeMatchText(entries.map(item => item.text).join(' ')).includes('ชอสนคา');

    if (!header) {
      return { items: [], declaredTotalQty, parserWarning: hasTableSignal, reason: hasTableSignal ? 'header-not-found' : 'no-table' };
    }

    const rowCandidates = entries.filter(item =>
      /^\d{1,2}$/.test(item.text) && Math.abs(item.x - header.rowX) <= 16 && Math.abs(item.y - header.y) > 5
    );
    if (rowCandidates.length === 0) {
      return { items: [], declaredTotalQty, parserWarning: true, reason: 'row-index-empty' };
    }

    const nearest = [...rowCandidates].sort((a, b) => Math.abs(a.y - header.y) - Math.abs(b.y - header.y))[0];
    const direction = Math.sign(nearest.y - header.y) || 1;
    const distance = item => (item.y - header.y) * direction;
    const sortedRows = rowCandidates.filter(item => distance(item) > 4).sort((a, b) => distance(a) - distance(b));
    const rowMarkers = [];
    let expected = 1;
    for (const candidate of sortedRows) {
      const rowNumber = parseInt(candidate.text, 10);
      if (rowNumber === expected) {
        rowMarkers.push(candidate);
        expected += 1;
      }
    }

    if (rowMarkers.length === 0) {
      return { items: [], declaredTotalQty, parserWarning: true, reason: 'row-sequence-empty' };
    }

    const footerDistances = entries
      .filter(item => {
        const normalized = normalizeMatchText(item.text);
        return normalized.includes('shopee order') || normalized.includes('powered by');
      })
      .map(distance)
      .filter(value => value > distance(rowMarkers[rowMarkers.length - 1]));
    const footerDistance = footerDistances.length ? Math.min(...footerDistances) : Infinity;

    const items = [];
    let parserWarning = false;

    rowMarkers.forEach((rowMarker, rowIndex) => {
      const currentDistance = distance(rowMarker);
      const previousDistance = rowIndex > 0 ? distance(rowMarkers[rowIndex - 1]) : 4;
      const nextDistance = rowIndex < rowMarkers.length - 1 ? distance(rowMarkers[rowIndex + 1]) : footerDistance;
      const lower = rowIndex === 0 ? 4 : (previousDistance + currentDistance) / 2;
      const upper = rowIndex < rowMarkers.length - 1
        ? (currentDistance + nextDistance) / 2
        : (Number.isFinite(footerDistance) ? footerDistance : Infinity);
      const rowEntries = entries.filter(item => {
        const d = distance(item);
        return d >= lower && d < upper && item.index !== rowMarker.index;
      });

      const qtyCandidates = rowEntries.filter(item =>
        /^\d{1,4}$/.test(item.text) && Math.abs(item.x - header.qtyX) <= 22
      ).sort((a, b) => {
        const aDistance = Math.abs(distance(a) - currentDistance) + Math.abs(a.x - header.qtyX) / 10;
        const bDistance = Math.abs(distance(b) - currentDistance) + Math.abs(b.x - header.qtyX) / 10;
        return aDistance - bDistance;
      });
      const qtyItem = qtyCandidates[0] || null;
      const qty = qtyItem ? parseInt(qtyItem.text, 10) : NaN;

      const productParts = rowEntries
        .filter(item => item.index !== (qtyItem && qtyItem.index) && item.x >= header.productX - 6 && item.x < header.qtyX - 8)
        .sort((a, b) => distance(a) - distance(b) || a.x - b.x || a.index - b.index);
      const legacyRowText = productParts.map(item => item.text).join(' ').trim();
      const readColumn = parts => {
        const lines = [];
        for (const part of parts) {
          const last = lines[lines.length - 1];
          if (!last || Math.abs(part.y - last.y) > 1) lines.push({ y: part.y, parts: [part] });
          else last.parts.push(part);
        }
        return lines.flatMap(line => line.parts.sort((a, b) => a.x - b.x || a.index - b.index))
          .map(part => part.text).join(' ').trim()
          .replace(/^(?:\p{M}+\s+)+/u, '')
          .replace(/(…|\.{3,})(?:\s+\p{M}+)+$/u, '$1');
      };
      // The variant baseline can sit between lines of a wrapped title.
      const titleText = header.variantX === undefined
        ? productParts.map(item => item.text).join(' ').trim()
        : readColumn(productParts.filter(item => item.x < header.variantX - 4));
      const variantText = header.variantX === undefined
        ? ''
        : readColumn(productParts.filter(item => item.x >= header.variantX - 4));
      const productText = [titleText, variantText].filter(Boolean).join(' ');

      if (!productText || !Number.isFinite(qty) || qty < 1) {
        parserWarning = true;
        return;
      }
      items.push({
        text: productText,
        qty,
        ...(legacyRowText !== productText ? { legacyRowText } : {}),
        ...(titleText && variantText ? { catalogPair: [titleText, variantText] } : {})
      });
    });

    if (items.length !== rowMarkers.length) parserWarning = true;
    return { items, declaredTotalQty, parserWarning, reason: parserWarning ? 'partial-row-parse' : 'positioned-columns' };
  };

  // TikTok may place only the total and an empty repeated table on a second page.
  // Require the complete known footer-only shape; unexpected text stays reviewable.
  const isTikTokTotalOnlyContinuation = (fullText, parsedItems, declaredTotalQty) =>
    Array.isArray(parsedItems) && parsedItems.length === 0 && Number.isFinite(declaredTotalQty) &&
    /^\s*Qty\s*Total\s*:\s*\d+\s+Order\s*ID\s*:\s*[A-Z0-9]+\s+In\s*transit\s*by\s*:\s*\d{1,2}\/\d{1,2}\/\d{4}\s+\d{1,2}:\d{2}\s+Product\s*Name\s+SKU\s+Seller\s*SKU\s+Qty\s*$/i.test(fullText);

  const hasQtyWarning = (items, declaredTotalQty, parserWarning = false) => {
    if (parserWarning) return true;
    if (!Number.isFinite(declaredTotalQty)) return false;
    const sum = (Array.isArray(items) ? items : []).reduce((total, item) => total + (parseInt(item && item.qty, 10) || 0), 0);
    return sum !== declaredTotalQty;
  };

  return {
    parseExplicitTotalQty,
    toPositionedPdfItems,
    parseTikTokPositionedItems,
    parseShopeePositionedItems,
    isTikTokTotalOnlyContinuation,
    hasQtyWarning
  };
});
