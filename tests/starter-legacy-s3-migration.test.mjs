import {test} from 'vitest';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {extractLegacyStarterInventory} from '../templates/starter/backend/src/deployment/providers/storage-legacy-s3.ts';
const tenantId='tenant-a',actor='actor-a',bucket='legacy-bucket',expectedBucketOwner='123456789012';
const key='tenants/'+Buffer.from(tenantId).toString('base64url')+'/starter/'+actor+'/12345678-1234-1234-1234-123456789012.txt';
const data=Buffer.from('abc'),etag='"etag"';
function fixture({drift=false,lock=false,foreign=false,body=data,unknownLock=false}={}){
 let listings=0;const calls=[];
 return {calls,client:{async send(command){
   const name=command.constructor.name,input=command.input;calls.push(name);
   assert.equal(input.Bucket,bucket);assert.equal(input.ExpectedBucketOwner,expectedBucketOwner);
   switch(name){
    case 'GetBucketVersioningCommand':return {Status:'Enabled'};
    case 'GetObjectLockConfigurationCommand':if(lock)return {ObjectLockConfiguration:{ObjectLockEnabled:'Enabled'}};throw Object.assign(Error('lock'),{name:unknownLock?'AccessDenied':'ObjectLockConfigurationNotFoundError'});
    case 'ListObjectsV2Command':listings++;return {Contents:[{Key:foreign?'tenants/foreign/key':key,Size:3,ETag:drift&&listings>1?'"changed"':etag}],IsTruncated:false};
    case 'HeadObjectCommand':assert.equal(input.IfMatch,etag);return {ETag:etag,ContentLength:3,VersionId:'s3-version',Metadata:{texttype:'plain'},ContentType:'application/octet-stream'};
    case 'GetObjectCommand':assert.equal(input.VersionId,'s3-version');assert.equal(input.IfMatch,etag);return {ETag:etag,ContentLength:3,VersionId:'s3-version',Body:{transformToWebStream:()=>new ReadableStream({start(c){c.enqueue(body);c.close();}})}};
    case 'GetObjectLegalHoldCommand':return {LegalHold:{Status:'ON'}};
    case 'GetObjectRetentionCommand':return {Retention:{Mode:'COMPLIANCE',RetainUntilDate:new Date('2030-01-01T00:00:00Z')}};
    default:throw Error('Unexpected or mutating command '+name);
   }
 }}};
}
const opts={tenantId,bucket,expectedBucketOwner};
test('exports exact owner-scoped bytes, stable version alias and reviewed digests using only reads',async()=>{
 const f=fixture({lock:true}),r=await extractLegacyStarterInventory(f.client,opts);
 assert.equal(r.entries.length,1);
 const e=r.entries[0];assert.equal(e.key,'documents/legacy/'+Buffer.from(actor).toString('base64url')+'/12345678-1234-1234-1234-123456789012.txt');
 assert.equal(e.contentType,'text/plain');assert.equal(e.legalHold,true);assert.equal(e.retainedUntil,Date.parse('2030-01-01T00:00:00Z'));
 assert.equal(e.sha256,createHash('sha256').update(data).digest('hex'));assert.equal(r.sourceManifest.objects[0].sourceVersion,'s3-version');
 assert.equal(r.importDigest,createHash('sha256').update(JSON.stringify(r.manifest)).digest('hex'));
 assert.equal((await extractLegacyStarterInventory(fixture({lock:true}).client,opts)).sourceDigest,r.sourceDigest);
 assert.ok(f.calls.every(n=>/^(Get|Head|List)/.test(n)));
});
test('rejects inventory drift, foreign prefix, oversized stream and unknown lock state',async()=>{
 for(const [config,pattern] of [[{drift:true},/changed/],[{foreign:true},/inventory row/],[{body:Buffer.from('abcd')},/exceeds/],[{unknownLock:true},/lock/]])await assert.rejects(extractLegacyStarterInventory(fixture(config).client,opts),pattern);
});
