import test from 'node:test';
import assert from 'node:assert/strict';
import {readDeliveryDiagnostics} from '../dist/server/delivery/provider-diagnostics.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'},operation={id:'00000000-0000-0000-0000-000000000001',revision:3,status:'running',createdAt:Date.now()-1000};
const sample=()=>({scope,operationId:operation.id,revision:3,mode:'fixture',observedAt:Date.now(),events:[{sequence:1,at:operation.createdAt,code:'build-started',raw:'secret payload'}]});
test('diagnostics only expose normalized codes and exact scoped revision',async()=>{
 const result=await readDeliveryDiagnostics(async()=>sample(),scope,operation);
 assert.equal(result.state,'available');assert.equal(result.events[0].code,'build-started');assert.ok(!JSON.stringify(result).includes('secret payload'));
});
test('invalid provider diagnostics and missing reader fail closed',async()=>{
 assert.equal((await readDeliveryDiagnostics(undefined,scope,operation)).state,'unavailable');
 for(const raw of [{...sample(),revision:2},{...sample(),scope:{...scope,tenantId:'foreign'}},{...sample(),events:[{sequence:1,at:operation.createdAt,code:'raw output'}]}])assert.equal((await readDeliveryDiagnostics(async()=>raw,scope,operation)).state,'unknown');
 assert.equal((await readDeliveryDiagnostics(()=>new Promise(()=>{}),scope,operation,5)).state,'unknown');
});
