import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const snapshots=require('../packmaster-reprint-snapshot.js');
const safety=require('../packmaster-pilot-safety.js');
const batch=require('../packmaster-batch.js');

test('unresolved full Batch prints and remains marked printed',async()=>{
 const events=[];let saved;
 const store=new Map();const storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 const order={id:'o1',displayItems:['ยังไม่ตั้งชื่อ'],originalQty:1,qtyWarning:true,unresolvedSku:true,resolvedAudit:[],pdfImage:'data:image/jpeg;base64,SYNTHETIC'};
 const s={Date,console,activeBatch:{id:'b1'},activeBatchId:'b1',batchApi:{...batch,saveBatch:async m=>(saved=m),loadBatch:async()=>({meta:saved,orders:[order]})},batchStorageReady:true,reprintSnapshotApi:{...snapshots,validateSnapshot:value=>snapshots.validateSnapshot(value),getBatchSnapshot:id=>snapshots.getBatchSnapshot(id,storage),clearBatchSnapshot:id=>snapshots.clearBatchSnapshot(id,storage)},reviewSummary:{total:1,ready:0,reviewSku:1},LiveMappedOrders:[order],MappedOrders:[order],orders:[order],getReviewFlags:()=>({ready:false}),upsertBatchMeta:()=>{},showToast:m=>events.push(m),printScopeApi:null,exceptionRows:[{types:['UNMAPPED']}],setPrintScopeMode(){},setPrintRenderActive(){},requestAnimationFrame:f=>f(),waitForPrintRender:async()=>{},document:{querySelector:()=>({})},thermalMode:false,window:{print:()=>events.push('print'),confirm:()=>true},
 printFlowApi:require('../packmaster-print-flow.js'),thermalFailedImages:new Set(),printFlightRef:{current:require('../packmaster-print-flow.js').createSingleFlight()},uploadGateRef:{current:{isActive:()=>false}},setPrintBusy(){}};
 vm.createContext(s);
 const mark=html.slice(html.indexOf('const markActiveBatchPrinted ='),html.indexOf('const handleClearActiveBatch'));
 const print=html.slice(html.indexOf('const handlePrint ='),html.indexOf('useEffect(() => {',html.indexOf('const handlePrint =')));
 vm.runInContext(mark+print+'\nglobalThis.runPrint=handlePrint;',s);
 await s.runPrint('FULL_BATCH');
 assert.ok(events.includes('print'),'full Batch must print, then ask the operator before marking it printed');
 assert.ok(saved?.printedAt,'printed status must be persisted');
 assert.equal(safety.getEffectiveBatchStatus({...saved,totalOrders:1,unmappedCount:1}),'COMPLETED');
 assert.equal(saved.resolvedSnapshot.orders[0].displayItems[0],'ยังไม่ตั้งชื่อ');
});

test('registry results and warnings can be saved as printed history',()=>{
 const store=new Map();const storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 const order={id:'o2',displayItems:['ยังไม่ตั้งชื่อ','SKU'],originalQty:1,qtyWarning:true,unresolvedSku:true,resolvedAudit:[{sourceText:'SKU',effectiveQty:1,resolution:'registry',keyword:'SKU',shortName:'สินค้า'}]};
 const result=snapshots.saveBatchSnapshot('b2',[order],'2026-11-05T00:00:00Z',()=>true,storage);
 assert.equal(result.orders[0].resolvedAudit[0].resolution,'registry');
 assert.equal(snapshots.getBatchSnapshot('b2',storage).orders[0].unresolvedSku,true);
});

function createBatchHarness({ initialBatch, orders }) {
 const events=[];const saveCalls=[];const toasts=[];
 const store=new Map();const storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
 if(initialBatch?.resolvedSnapshot){
  snapshots.saveBatchSnapshot(initialBatch.id,initialBatch.resolvedSnapshot.orders,initialBatch.resolvedSnapshot.completedAt,()=>true,storage);
 }
 const clone=v=>JSON.parse(JSON.stringify(v));
 let activeBatch=clone(initialBatch);
 let saved=null;
 const flight=require('../packmaster-print-flow.js').createSingleFlight();
 class PDF {addImage(){events.push('addImage')} save(){events.push('download')} addPage(){events.push('addPage')}}
 const s={
  Date,console,
  activeBatch,
  activeBatchId:activeBatch.id,
  batchApi:{
   ...batch,
   saveBatch:async(m,o)=>{saved=clone(m);saveCalls.push({meta:clone(m),orders:clone(o)});return saved;},
   loadBatch:async()=>({meta:saved||activeBatch,orders})
  },
  batchStorageReady:true,
  reprintSnapshotApi:{
   ...snapshots,
   validateSnapshot:value=>snapshots.validateSnapshot(value),
   getBatchSnapshot:id=>snapshots.getBatchSnapshot(id,storage),
   clearBatchSnapshot:id=>snapshots.clearBatchSnapshot(id,storage)
  },
  reviewSummary:{total:orders.length,ready:orders.filter(o=>!o.unresolvedSku&&!o.qtyWarning).length,reviewSku:0},
  LiveMappedOrders:orders,
  MappedOrders:orders,
  orders,
  getReviewFlags:order=>({ready:!order.unresolvedSku&&!order.qtyWarning}),
  upsertBatchMeta:meta=>{activeBatch=meta;s.activeBatch=meta;},
  showToast:(m,type)=>toasts.push({message:m,type}),
  printScopeApi:null,
  exceptionRows:orders.filter(o=>o.unresolvedSku||o.qtyWarning).map(()=>({types:['UNMAPPED']})),
  setPrintScopeMode:()=>{},
  setPrintRenderActive:()=>{},
  setExportStatus:()=>{},
  setExportRenderOrder:()=>{},
  setTimeout:f=>f(),
  requestAnimationFrame:f=>f(),
  document:{querySelector:()=>({}),getElementById:()=>({})},
  waitForPrintRender:async()=>{},
  waitForLabelRender:async()=>{},
  thermalMode:false,
  thermalFailedImages:new Set(),
  printFlightRef:{current:flight},
  uploadGateRef:{current:{isActive:()=>false}},
  setPrintBusy:()=>{},
  printFlowApi:require('../packmaster-print-flow.js'),
  window:{
   print:()=>events.push('print'),
   confirm:msg=>{events.push(['confirm',msg]);return true;},
   jspdf:{jsPDF:PDF},
   html2canvas:async()=>({toDataURL:()=>'',width:2,height:2})
  }
 };
 vm.createContext(s);
 const mark=html.slice(html.indexOf('const markActiveBatchPrinted ='),html.indexOf('const handleClearActiveBatch'));
 const print=html.slice(html.indexOf('const handlePrint ='),html.indexOf('useEffect(() => {',html.indexOf('const handlePrint =')));
 const exportPdf=html.slice(html.indexOf('const handleExportPDF ='),html.indexOf('const prepareSkuRules'));
 vm.runInContext(mark+print+exportPdf+'\nglobalThis.runPrint=handlePrint;\nglobalThis.runExport=handleExportPDF;',s);
 return {
  s,
  events,
  saveCalls,
  toasts,
  flight,
  getActiveBatch:()=>activeBatch,
  getSaved:()=>saved
 };
}

test('full PDF export proceeds with unresolved items and never marks a fresh batch printed',async()=>{
 const order={id:'o3',displayItems:['ยังไม่ตั้งชื่อ'],originalQty:1,qtyWarning:false,unresolvedSku:true,resolvedAudit:[],pdfImage:'data:image/jpeg;base64,SYNTHETIC'};
 const h=createBatchHarness({initialBatch:{id:'b-fresh',printedAt:null,resolvedSnapshot:null},orders:[order]});
 await h.s.runExport('FULL_BATCH');
 assert.deepEqual(h.events,['addImage','download']);
 assert.equal(h.saveCalls.length,0,'Save PDF must not write batch completion metadata');
 assert.equal(h.getActiveBatch().printedAt,null,'fresh batch printedAt must remain null after Save PDF');
 assert.equal(h.getActiveBatch().resolvedSnapshot,null,'fresh batch resolvedSnapshot must remain null after Save PDF');
 assert.equal(h.flight.isActive(),false,'Save PDF must release the single-flight gate');
 assert.ok(h.toasts.some(t=>t.type==='success'&&/ดาวน์โหลด PDF เรียบร้อย 1 หน้า/.test(t.message)));
});

test('full PDF export on an already printed batch leaves printedAt and resolvedSnapshot untouched',async()=>{
 const originalSnapshot=snapshots.validateSnapshot({
  batchId:'b-printed',
  completedAt:'2026-11-06T00:00:00.000Z',
  orders:[{id:'o4',displayItems:['สินค้าเดิม'],originalQty:2,qtyWarning:false,unresolvedSku:false,resolvedAudit:[{sourceText:'SKU-4',effectiveQty:2,resolution:'registry',keyword:'SKU-4',shortName:'สินค้าเดิม'}]}]
 });
 const order={...originalSnapshot.orders[0],historicalSnapshot:true,pdfImage:'data:image/jpeg;base64,SYNTHETIC'};
 const h=createBatchHarness({initialBatch:{id:'b-printed',printedAt:originalSnapshot.completedAt,resolvedSnapshot:originalSnapshot},orders:[order]});
 await h.s.runExport('FULL_BATCH');
 assert.deepEqual(h.events,['addImage','download']);
 assert.equal(h.saveCalls.length,0,'Save PDF on a printed batch must not persist a new batch revision');
 assert.equal(h.getActiveBatch().printedAt,'2026-11-06T00:00:00.000Z','printedAt must stay unchanged after Save PDF');
 assert.deepEqual(h.getActiveBatch().resolvedSnapshot,originalSnapshot,'resolvedSnapshot must stay unchanged after Save PDF');
 assert.equal(h.flight.isActive(),false,'Save PDF must release the single-flight gate');
});

test('reprinting an already printed batch via handlePrint still succeeds without asking confirmation again',async()=>{
 const originalSnapshot=snapshots.validateSnapshot({
  batchId:'b-reprint',
  completedAt:'2026-11-06T00:00:00.000Z',
  orders:[{id:'o5',displayItems:['สินค้าเดิม'],originalQty:1,qtyWarning:false,unresolvedSku:false,resolvedAudit:[]}]
 });
 const order={...originalSnapshot.orders[0],historicalSnapshot:true,pdfImage:'data:image/jpeg;base64,SYNTHETIC'};
 const h=createBatchHarness({initialBatch:{id:'b-reprint',printedAt:originalSnapshot.completedAt,resolvedSnapshot:originalSnapshot},orders:[order]});
 await h.s.runPrint('FULL_BATCH');
 assert.ok(h.events.includes('print'),'reprint must still invoke window.print');
 assert.equal(h.events.some(e=>Array.isArray(e)&&e[0]==='confirm'),false,'reprint must not ask the first-time confirmation again');
 assert.equal(h.getActiveBatch().printedAt,'2026-11-06T00:00:00.000Z');
 assert.deepEqual(h.getActiveBatch().resolvedSnapshot,originalSnapshot);
});

test('autosave does not erase printed timestamp merely because exceptions remain',()=>{
 assert.match(html,/printedAt: activeBatch\.printedAt/);
 assert.doesNotMatch(html,/printedAt: printBlocked \? null/);
});
