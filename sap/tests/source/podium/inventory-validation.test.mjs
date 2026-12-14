import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryQuery,inventoryPage,parseInventoryCursor} from '../dist/server/delivery/runtime-inventory.js';
import {websiteInventoryQuery} from '../dist/server/flow/website-inventory.js';
const id='00000000-0000-0000-0000-000000000001';
test('resource filtering validates UUID and domain without accepting scope overrides',()=>{
 assert.equal(inventoryQuery('altair',{resourceId:id,kind:'backup'}).resourceId,id);
 for(const q of [{resourceId:'../foreign'},{resourceId:[id]},{tenantId:'foreign'},{kind:'mobile'}])assert.throws(()=>inventoryQuery('altair',q));
 assert.throws(()=>inventoryQuery('flow',{resourceId:id}));
});
test('website status and cursor validation is strict',()=>{
 assert.deepEqual(websiteInventoryQuery({status:'ready',cursor:'100:'+id}),{status:'ready',before:{at:100,id}});
 for(const q of [{status:'succeeded'},{status:['ready']},{cursor:'bad'},{resourceId:id},{cursor:'9007199254740992:'+id}])assert.throws(()=>websiteInventoryQuery(q));
 assert.deepEqual(parseInventoryCursor('0:'+id),{at:0,id});
});
test('shared keyset page preserves row type and returns cursor only when more rows exist',()=>{
 const rows=Array.from({length:101},(_,i)=>({id,createdAt:101-i,status:'ready'}));
 const page=inventoryPage(rows);assert.equal(page.operations.length,100);assert.equal(page.nextCursor,'2:'+id);
 assert.equal(inventoryPage(rows.slice(0,100)).nextCursor,null);assert.equal(inventoryPage([]).nextCursor,null);
});
