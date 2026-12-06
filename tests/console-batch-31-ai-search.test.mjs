import assert from 'node:assert/strict';
import {test} from 'vitest';
import {InMemoryStore} from '../packages/sdk/dist/index.js';
import {consoleAI} from '../templates/starter/backend/src/services/console-ai.ts';
import {searchDiagnostics, searchObservationFresh} from '../templates/starter/backend/src/services/search-diagnostics.ts';
const ctx={tenantId:'alpha',actorId:'reviewer',permissions:['console:ai:reconcile']};
const input={model:'m',prompt:'hello',maxOutputTokens:8,key:'batch31-request-00001'};
test('IDP-11-037: empty, stale, provider error and timeout observations',async()=>{
 const empty=await searchDiagnostics(async()=>[],()=>1000);
 assert.equal(empty.status,'ok');assert.equal(searchObservationFresh(empty,31000),false);
 const failed=await searchDiagnostics(async()=>{throw Error('private diagnostic');});
 assert.equal(failed.status,'degraded');assert.ok(!JSON.stringify(failed).includes('private'));
 assert.equal((await searchDiagnostics(()=>new Promise(()=>{}),Date.now,5)).status,'degraded');
});
test('IDP-11-038/039/040/043: scoped catalog, usage and durable budget CAS',async()=>{
 const store=new InMemoryStore();const opts={models:['m'],monthlyTokens:100,providerId:'fixture',rate:{currency:'USD',inputMicrosPerMillion:1000000,outputMicrosPerMillion:1000000},provider:{async generate(){return {text:'ok',inputTokens:3,outputTokens:2}}}};
 const ai=consoleAI(store,opts);await ai.reviseBudget(ctx,{expectedRevision:0,limit:40});
 await assert.rejects(ai.reviseBudget(ctx,{expectedRevision:0,limit:50}),/changed/);
 await assert.rejects(ai.reviseBudget({...ctx,permissions:[]},{expectedRevision:1,limit:50}),/reviewer/);
 await ai.generate(ctx,input);
 const status=await consoleAI(store,opts).status(ctx);
 assert.equal(status.limit,40);assert.equal(status.revision,1);assert.equal(status.catalog[0].provider,'fixture');
 assert.equal(status.usage.inputTokens,3);assert.equal(status.usage.outputTokens,2);assert.equal(status.usage.estimatedCost.micros,5);assert.equal(status.guardrails.retryAmbiguous,false);
 assert.equal((await ai.status({...ctx,tenantId:'beta'})).usage.completed,0);
});
test('IDP-11-041/042: timeout retains reservation; compatible pre-dispatch fallback only',async()=>{
 let fallback=0;const store=new InMemoryStore();const provider={async generate(_request,signal){return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true}));}};
 const alt={provider:{async generate(){fallback++;return {text:'ok',inputTokens:1,outputTokens:1}}},models:['m'],ready:async()=>true};
 const ai=consoleAI(store,{provider,models:['m'],monthlyTokens:100,timeoutMs:5,ready:async()=>true,fallback:alt});
 await assert.rejects(ai.generate(ctx,input),/ambiguous/);assert.equal(fallback,0);assert.equal((await ai.status(ctx)).reserved,13);assert.equal((await ai.status(ctx)).used,0);
 const next=consoleAI(store,{provider,models:['m'],monthlyTokens:100,ready:async()=>false,fallback:alt});
 await next.generate(ctx,{...input,key:'batch31-request-00002'});assert.equal(fallback,1);
});
