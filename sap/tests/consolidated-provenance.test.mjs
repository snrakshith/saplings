import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fixtureProviderReceipt} from '../server/app/provider-receipt.ts';
const root=new URL('../../',import.meta.url);
const read=path=>readFileSync(new URL(path,root));
const json=path=>JSON.parse(read(path));
test('all seven source inventories reconcile to the disposition register and preserved bytes',()=>{
 const products=['siza','podium','harbor','kingsman','pigeon','pulse','kubera'],register=json('sap/docs/SOURCE-DISPOSITION-REGISTER.json'),records=new Map(register.records.map(r=>[r.product+'\0'+r.source,r]));
 assert.equal(records.size,register.records.length);let count=0;
 for(const product of products)for(const row of json('sap/docs/'+product+'-source-import.json').files){
  const item=records.get(product+'\0'+row.source);assert.ok(item,row.source);assert.equal(item.sha,row.sha);assert.equal(item.destination,row.destination);
  assert.ok(existsSync(new URL(row.destination,root)),row.destination);
  const bytes=read(row.destination);const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  if(row.state!=='native-exact')assert.equal(hash,row.sha,row.destination);
  count++;
 }
 assert.equal(count,records.size);assert.equal(count,1550);
});
test('shared provider receipts bind every scope and payload field',()=>{
 const input={tenantId:'a',scope:'service',operationId:'one',providerId:'mock',providerRevision:1,payloadSha256:'a'.repeat(64)};
 const receipt=fixtureProviderReceipt(input);assert.equal(receipt.providerVerified,false);assert.deepEqual(fixtureProviderReceipt(input),receipt);
 for(const patch of [{tenantId:'b'},{scope:'other'},{operationId:'two'},{providerId:'smtp'},{providerRevision:2},{payloadSha256:'b'.repeat(64)}])assert.notEqual(fixtureProviderReceipt({...input,...patch}).bindingSha256,receipt.bindingSha256);
 assert.throws(()=>fixtureProviderReceipt({...input,providerRevision:0}));
});
