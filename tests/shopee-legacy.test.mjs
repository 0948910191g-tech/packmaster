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
test('exact local aliases must also agree with printed pack, volume and scent', () => {
  for (const [title, variant, name] of [
    ['HAKU 6 ห่อ', 'กลิ่นลาเวนเดอร์', 'ลาเวนเดอร์ 12 ห่อ'],
    ['Alcohol', '1 ลิตร', '5L'],
    ['HOYA', '12 ห่อ', 'เด้งม่วง6'],
    ['Wash Gloves', '1 ห่อ White Musk', 'ถุงมือ English 1ห่อ']
  ]) {
    const item = { text: variant ? title+' '+variant : title, catalogPair:[title,variant] };
    assert.equal(run(item, [[title,variant,name]]).reason, 'label_name_conflict');
  }
});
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
test('variant overrides title volume on Shopee and TikTok, while self-contradictory or mismatched variants still require review',()=>{
 const item={text:'Alcohol 1 ลิตร 5L', catalogPair:['Alcohol 1 ลิตร','5L']};
 assert.equal(run(item,[['Alcohol 1 ลิตร','5L','5L']]).status,'matched');
 assert.equal(run(item,[['Alcohol 1 ลิตร','5L','1L']]).reason,'label_name_conflict');
 const selfConflict={text:'Alcohol 1 ลิตร หรือ 5L', catalogPair:['Alcohol','1 ลิตร หรือ 5L']};
 assert.equal(run(selfConflict,[['Alcohol','1 ลิตร หรือ 5L','5L']]).status,'ambiguous');
 const noVariant={text:'Alcohol 1 ลิตร', catalogPair:['Alcohol 1 ลิตร','']};
 assert.equal(run(noVariant,[['Alcohol 1 ลิตร','','5L']]).reason,'label_name_conflict');
});

function compareNames(first, second, title='แพ็ค 6 ห่อ HAKU Extra Cooling', variant='กลิ่นลาเวนเดอร์') {
  const legacyRowText = title + ' ' + variant + ' เย็น';
  return run({text:title+' เย็น '+variant, catalogPair:[title+' เย็น',variant],legacyRowText},
    [[title+' เย็น',variant,first],[legacyRowText,'',second]]);
}
test('allow omitted pack unit only when the PDF confirms the count',()=>{
  for(const names of [['เย็น ม.6ห่อ','เย็น ม.6'],['เย็น ม.6','เย็น ม.6 ห่อ']]){
    assert.equal(compareNames(...names).rule?.shortName,names[0]);
  }
});
test('retain review for different units, colors, scents, formulas and counts',()=>{
  for(const name of ['เย็น ม.6ลัง','เย็น ม.16','เย็น ข.6','เย็น ม.6 มะลิ','เย็น ม.6 ไม่มีน้ำหอม']){
    assert.equal(compareNames('เย็น ม.6ห่อ',name).status,'ambiguous');
  }
  for(const title of ['HAKU','16 ห่อ HAKU','6 ห่อ แถม 1','6 ห่อ หรือ 12 ห่อ']){
    assert.equal(compareNames('เย็น ม.6ห่อ','เย็น ม.6',title).status,'ambiguous');
  }
});
test('glove shorthand needs the exact scent and pack on the label',()=>{
 const check=(variant,name)=>compareNames(name,'ถุงมือ กลิ่น English 1ห่อ','HOYA Wash Gloves',variant).status;
 assert.equal(check('1 ห่อ กลิ่น EnglishPear','ถุงมือ English Pear 1 ห่อ'),'matched');
 for(const variant of ['1 ห่อ White Musk','2 ห่อ EnglishPear','1 ห่อ EnglishPear & Freesia'])
   assert.equal(check(variant,'ถุงมือ English Pear 1 ห่อ'),'ambiguous');
 assert.equal(check('1 ห่อ EnglishPear','ถุงมือ White Musk 1 ห่อ'),'ambiguous');
});
