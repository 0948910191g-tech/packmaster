(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PackMasterPdfStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const DB_NAME = 'packmaster-pdf-blobs-v1';
  const DB_VERSION = 1;
  const BLOB_STORE = 'pdfBlobs';
  const CHECKPOINT_STORE = 'importCheckpoints';
  const DEFAULT_PRINT_CHUNK_SIZE = 100;
  const MAX_PDF_BATCH_PAGES = 1000;

  const requestToPromise = (request) => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB PDF store request failed'));
  });

  const transactionToPromise = (transaction) => new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('IndexedDB PDF store transaction failed'));
    transaction.onabort = () => reject(transaction.error || new Error('IndexedDB PDF store transaction aborted'));
  });

  let dbPromise = null;

  const openDb = () => {
    if (dbPromise) return dbPromise;
    const indexedDb = root && root.indexedDB;
    if (!indexedDb) return Promise.reject(new Error('IndexedDB is not available in this browser'));

    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDb.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(BLOB_STORE)) {
          db.createObjectStore(BLOB_STORE, { keyPath: 'blobKey' });
        }
        if (!db.objectStoreNames.contains(CHECKPOINT_STORE)) {
          db.createObjectStore(CHECKPOINT_STORE, { keyPath: 'batchId' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error('เปิด PDF Blob storage ไม่สำเร็จ'));
      };
      request.onblocked = () => {
        dbPromise = null;
        reject(new Error('PDF Blob storage ถูก Browser block กรุณาปิดแท็บ PackMaster อื่นแล้วลองใหม่'));
      };
    });
    return dbPromise;
  };

  const savePdfBlob = async (blobKey, blob, meta = {}) => {
    if (!blobKey) throw new Error('blobKey is required');
    if (!blob) throw new Error('PDF blob is required');
    const db = await openDb();
    const tx = db.transaction(BLOB_STORE, 'readwrite');
    tx.objectStore(BLOB_STORE).put({
      blobKey,
      blob,
      name: String(meta.name || blob.name || ''),
      size: Number(meta.size || blob.size || 0),
      updatedAt: new Date().toISOString()
    });
    await transactionToPromise(tx);
    return blobKey;
  };

  const getPdfBlob = async (blobKey) => {
    if (!blobKey) return null;
    const db = await openDb();
    const tx = db.transaction(BLOB_STORE, 'readonly');
    const record = await requestToPromise(tx.objectStore(BLOB_STORE).get(blobKey));
    await transactionToPromise(tx);
    return record && record.blob ? record.blob : null;
  };

  const saveImportCheckpoint = async (checkpoint) => {
    if (!checkpoint || !checkpoint.batchId) throw new Error('checkpoint.batchId is required');
    const db = await openDb();
    const tx = db.transaction(CHECKPOINT_STORE, 'readwrite');
    tx.objectStore(CHECKPOINT_STORE).put({
      ...checkpoint,
      updatedAt: new Date().toISOString()
    });
    await transactionToPromise(tx);
  };

  const loadImportCheckpoint = async (batchId) => {
    if (!batchId) return null;
    const db = await openDb();
    const tx = db.transaction(CHECKPOINT_STORE, 'readonly');
    const record = await requestToPromise(tx.objectStore(CHECKPOINT_STORE).get(batchId));
    await transactionToPromise(tx);
    return record || null;
  };

  const clearImportCheckpoint = async (batchId) => {
    if (!batchId) return;
    const db = await openDb();
    const tx = db.transaction(CHECKPOINT_STORE, 'readwrite');
    tx.objectStore(CHECKPOINT_STORE).delete(batchId);
    await transactionToPromise(tx);
  };

  const estimateStorage = async () => {
    try {
      const storage = root && root.navigator && root.navigator.storage;
      if (!storage || typeof storage.estimate !== 'function') return null;
      const info = await storage.estimate();
      const quota = Number(info && info.quota) || 0;
      const usage = Number(info && info.usage) || 0;
      return { quota, usage, available: Math.max(0, quota - usage) };
    } catch (err) {
      return null;
    }
  };

  const createPageImageCache = ({ maxEntries = 30, maxOpenDocs = 3 } = {}) => {
    const imageCache = new Map();
    const docCache = new Map();
    const inflightPages = new Map();

    const getCachedImage = (key) => {
      if (!imageCache.has(key)) return null;
      const val = imageCache.get(key);
      imageCache.delete(key);
      imageCache.set(key, val);
      return val;
    };

    const setCachedImage = (key, dataUrl) => {
      if (imageCache.has(key)) imageCache.delete(key);
      imageCache.set(key, dataUrl);
      while (imageCache.size > maxEntries) {
        const oldestKey = imageCache.keys().next().value;
        imageCache.delete(oldestKey);
      }
    };

    const getPdfDoc = async (blobKey) => {
      if (docCache.has(blobKey)) {
        const doc = docCache.get(blobKey);
        docCache.delete(blobKey);
        docCache.set(blobKey, doc);
        return doc;
      }
      const pdfjs = root && root.pdfjsLib;
      if (!pdfjs) throw new Error('โหลดระบบอ่าน PDF ไม่สำเร็จ กรุณารีเฟรชหน้าเว็บ');
      const blob = await getPdfBlob(blobKey);
      if (!blob) throw new Error(`ไม่พบไฟล์ PDF ต้นฉบับในเครื่อง (${blobKey}) กรุณาอัปโหลดไฟล์ใหม่อีกครั้ง`);
      const arrayBuffer = await blob.arrayBuffer();
      const pdf = await pdfjs.getDocument({ data: arrayBuffer, isEvalSupported: false }).promise;
      docCache.set(blobKey, pdf);
      while (docCache.size > maxOpenDocs) {
        const oldestKey = docCache.keys().next().value;
        const oldestDoc = docCache.get(oldestKey);
        docCache.delete(oldestKey);
        if (oldestDoc && typeof oldestDoc.destroy === 'function') {
          oldestDoc.destroy().catch(() => {});
        }
      }
      return pdf;
    };

    const renderOrderPage = async (order, { scale = 2.5, quality = 0.9 } = {}) => {
      if (!order) return '';
      if (order.pdfImage) return order.pdfImage;
      if (!order.pdfBlobKey || !order.sourcePage) return '';

      const cacheKey = `${order.pdfBlobKey}:${order.sourcePage}:${scale}`;
      const cached = getCachedImage(cacheKey);
      if (cached) return cached;

      if (inflightPages.has(cacheKey)) {
        return inflightPages.get(cacheKey);
      }

      const promise = (async () => {
        const pdf = await getPdfDoc(order.pdfBlobKey);
        const page = await pdf.getPage(order.sourcePage);
        const viewport = page.getViewport({ scale });
        const canvas = root.document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        try {
          await page.render({ canvasContext: context, viewport }).promise;
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          setCachedImage(cacheKey, dataUrl);
          return dataUrl;
        } finally {
          canvas.width = 1;
          canvas.height = 1;
          if (typeof page.cleanup === 'function') page.cleanup();
        }
      })();

      inflightPages.set(cacheKey, promise);
      try {
        return await promise;
      } finally {
        inflightPages.delete(cacheKey);
      }
    };

    const clear = () => {
      imageCache.clear();
      inflightPages.clear();
      for (const doc of docCache.values()) {
        if (doc && typeof doc.destroy === 'function') {
          doc.destroy().catch(() => {});
        }
      }
      docCache.clear();
    };

    return { renderOrderPage, clear };
  };

  const buildPrintChunks = (totalCount, chunkSize = DEFAULT_PRINT_CHUNK_SIZE) => {
    const total = Math.max(0, parseInt(totalCount, 10) || 0);
    const size = Math.max(1, parseInt(chunkSize, 10) || DEFAULT_PRINT_CHUNK_SIZE);
    if (total === 0) return [];
    const chunks = [];
    for (let start = 0; start < total; start += size) {
      const end = Math.min(total, start + size);
      chunks.push({
        index: chunks.length,
        start,
        end,
        label: `ชุดที่ ${chunks.length + 1} (${start + 1}–${end})`
      });
    }
    return chunks;
  };

  const sliceOrdersForChunk = (orders, chunkIndex, chunkSize = DEFAULT_PRINT_CHUNK_SIZE) => {
    const rows = Array.isArray(orders) ? orders : [];
    if (chunkIndex === null || chunkIndex === undefined || chunkIndex === 'ALL') return rows;
    const idx = Math.max(0, parseInt(chunkIndex, 10) || 0);
    const size = Math.max(1, parseInt(chunkSize, 10) || DEFAULT_PRINT_CHUNK_SIZE);
    const start = idx * size;
    return rows.slice(start, start + size);
  };

  return {
    DB_NAME,
    DB_VERSION,
    DEFAULT_PRINT_CHUNK_SIZE,
    MAX_PDF_BATCH_PAGES,
    savePdfBlob,
    getPdfBlob,
    saveImportCheckpoint,
    loadImportCheckpoint,
    clearImportCheckpoint,
    estimateStorage,
    createPageImageCache,
    buildPrintChunks,
    sliceOrdersForChunk
  };
});
