import test from 'node:test';
import assert from 'node:assert/strict';
import matcher from '../packmaster-registry-matcher.js';
import parser from '../packmaster-pdf-parser.js';
import id from '../packmaster-registry-identity.js';
import registry from '../packmaster-marketplace-registry.js';
const row = (variant='1 ห่อ White Musk') => parser.parseShopeePositionedItems([
 ['#',21,402],['ชื่อสินค้า',48,402],['ตัวเลือกสินค้า',362,402],['จำนวน',527,402],
 ['1',21,375],['Wash Gloves',48,383],['เช็ดตัว',48,367],[variant,362,375],['1',527,375]
].map(([text,x,y])=>({text,x,y})),1).items[0];
function run(item, entries){
 const idx=id.buildIndex(registry.createEmptyStore(),registry);
 idx.SHOPEE.localProducts=entries.map(([productText,variantText,shortName],i)=>({id:String(i),productText,variantText,shortName}));
 return matcher.match(idx,'SHOPEE',item,matcher.newAssignments(),id);
}
const old=['Wash Gloves 1 ห่อ White Musk เช็ดตัว','','White Musk 1 ห่อ'];
test('wrapped legacy exact match survives JSON storage and keeps variants distinct',()=>{
 assert.equal(run(JSON.parse(JSON.stringify(row())),[old]).rule?.shortName,old[2]);
 assert.notEqual(run(row('1 ห่อ English Pear'),[old]).status,'matched');
});
test('disagreeing exact names require review',()=>{
 assert.equal(run(row(),[old,['Wash Gloves เช็ดตัว','1 ห่อ White Musk','other']]).status,'ambiguous');
});
for(const [variant,name] of [['สีชมพู 10 ห่อ','เด้งม่วง10'],['1 ห่อ White Musk','English Pear 1 ห่อ'],['2 ห่อ','ถุงมือ 3 ห่อ'],['ไม่มีน้ำหอม','มีน้ำหอม']]){
 test('reject contradictory name '+name,()=>assert.equal(run(row(variant),[['Wash Gloves เช็ดตัว',variant,name]]).status,'ambiguous'));
}
test('stale legacy text cannot substitute another product',()=>{
 assert.notEqual(run({...row('1 ห่อ'),legacyRowText:old[0]},[old]).status,'matched');
});
test('conflicting volumes require review',()=>{
 const item={text:'Alcohol 1 ลิตร 5L', catalogPair:['Alcohol 1 ลิตร','5L']};
 assert.equal(run(item,[['Alcohol 1 ลิตร','5L','5L']]).status,'ambiguous');
});
