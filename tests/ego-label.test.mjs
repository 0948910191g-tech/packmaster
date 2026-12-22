import test from 'node:test';
import assert from 'node:assert/strict';
import sku from '../packmaster-sku-matcher.js';
import matcher from '../packmaster-registry-matcher.js';
test('preserve per-unit specifications',()=>{
 for(const name of ['1ซอง/1แผ่น','95% 1L','1.5 ลิตร']) assert.equal(sku.getAggregatedShortName(name,3),name+' ×3');
});
test('catalog title cannot certify itself as an internal name',()=>{
 const candidate={platform:'SHOPEE',sellerSku:'ABC',productId:'123',modelId:'55',productName:'ทิชชู่เปียก ขนาด 1ซอง/1แผ่น',variantName:null};
 const e={status:'found',identityType:'seller_sku',sellerSku:'ABC',candidate};
 const a=matcher.upsertAssignment(matcher.newAssignments(),'SHOPEE',e,candidate.productName);
 assert.equal(matcher.match({},'SHOPEE',{sellerSku:'ABC'},a,{resolve:()=>e}).reason,'internal_name_not_assigned');
});

test('Shopee seller code alone is not a verified packing label',()=>{
 const candidate={platform:'SHOPEE',sellerSku:'SKU',productId:'123',modelId:'55',productName:'Product',variantName:null};
 const e={status:'found',identityType:'seller_sku',sellerSku:'SKU',candidate};
 const a=matcher.upsertAssignment(matcher.newAssignments(),'SHOPEE',e,'sku');
 assert.equal(matcher.match({},'SHOPEE',{sellerSku:'SKU'},a,{resolve:()=>e}).reason,'internal_name_not_assigned');
});
