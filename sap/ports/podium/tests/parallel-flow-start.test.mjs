import test from 'node:test';
import assert from 'node:assert/strict';
import {createBackendMountHost,prepareBackendSecretMounts} from '../dist/server/flow/backend-secret-injection.js';
import {promoteTraffic} from '../dist/server/flow/traffic-promotion.js';
import {createPlayPublisher,createAppStorePublisher} from '../dist/server/flow/store-publication.js';
import {rollbackOta} from '../dist/server/flow/ota-rollback.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'},signal=new AbortController().signal;
const container={id:'c1',status:'running',requestedBy:'editor',approvedBy:'operator',plan:{kind:'container',name:'api',spec:{}}};
test('backend mount resolves references only and rejects public env',async()=>{
 const host={async authorize(){return true;},async resolve(){return {secretName:'api-secret',key:'password'};}};
 assert.deepEqual(await prepareBackendSecretMounts(scope,container,{DB_PASSWORD:'secret:api/db'},host,signal),[{name:'DB_PASSWORD',reference:'secret:api/db',secretName:'api-secret',key:'password'}]);
 await assert.rejects(prepareBackendSecretMounts(scope,container,{VITE_PASSWORD:'secret:api/db'},host,signal));
 await assert.rejects(prepareBackendSecretMounts(scope,{...container,plan:{kind:'mobile'}},{},host,signal));
});
test('traffic selection requires independently healthy target and CAS',async()=>{
 let selected={revision:1,operationId:'old',previousOperationId:null};
 const port={async get(){return selected;},async authorize(){return true;},async observeHealthy(){return true;},async select(s,n,r,id,prev){if(r!==selected.revision)return false;selected={revision:r+1,operationId:id,previousOperationId:prev};return true;}};
 assert.equal((await promoteTraffic(port,scope,{...container,status:'succeeded'},'operator',1,signal)).operationId,'c1');
 await assert.rejects(promoteTraffic(port,scope,{...container,status:'succeeded'},'operator',1,signal));
});
test('store publishers enforce platform, identity and dispatch fence',async()=>{
 let uploads=0;
 const port={async authorize(){return true;},async alive(){return true;},async dispatch(i,write){await write();return 'submitted';},async upload(i,id){assert.equal(id,'com.example.app');uploads++;}};
 for(const [platform,format,runner,make] of [['android','aab','linux',createPlayPublisher],['ios','ipa','macos',createAppStorePublisher]]){
  const operation={...container,plan:{kind:'mobile',name:'app',spec:{platform,releaseKind:'native',commit:'a'.repeat(40),androidApplicationId:'com.example.app',iosBundleId:'com.example.app'}}};
  const input={scope,operation,signal,fence:'fence',build:{commit:operation.plan.spec.commit,runner},artifact:{format,sha256:'a'.repeat(64)}};
  assert.equal(await make(port)(input),'submitted');
  assert.equal(await make(port)({...input,artifact:{...input.artifact,format:'apk'}}),'rejected-before-write');
 }
 assert.equal(uploads,2);
});
test('OTA rollback selects verified same-runtime release only',async()=>{
 const spec={framework:'expo',releaseKind:'ota',profileId:'app',repository:'owner/app',platform:'android',channel:'test',runtimeVersion:'1'};
 const current={...container,id:'new',status:'succeeded',plan:{kind:'mobile',spec}},target={...current,id:'old'};
 const port={async get(){return {revision:2,operationId:'new'};},async authorize(){return true;},async verify(){return true;},async select(){return true;}};
 assert.equal((await rollbackOta(port,scope,current,target,2,'operator',signal)).operationId,'old');
 await assert.rejects(rollbackOta(port,scope,current,{...target,plan:{kind:'mobile',spec:{...spec,runtimeVersion:'2'}}},2,'operator',signal));
});

test('reviewed backend mounts bind workload, scope and identity without returning bytes',async()=>{
 let identity=true;
 const host=createBackendMountHost({bindings:[{scope,workload:'api',reference:'secret:api/db',secretName:'api-secret',key:'password'}],authorize:async()=>true,verifyIdentity:async()=>identity});
 assert.equal((await prepareBackendSecretMounts(scope,container,{DB_PASSWORD:'secret:api/db'},host,signal))[0].secretName,'api-secret');
 await assert.rejects(prepareBackendSecretMounts({...scope,tenantId:'two'},container,{DB_PASSWORD:'secret:api/db'},host,signal));
 await assert.rejects(prepareBackendSecretMounts(scope,{...container,plan:{...container.plan,name:'other'}},{DB_PASSWORD:'secret:api/db'},host,signal));
 for(const name of ['NUXT_PUBLIC_KEY','GATSBY_KEY','BASH_ENV','PYTHONPATH'])await assert.rejects(prepareBackendSecretMounts(scope,container,{[name]:'secret:api/db'},host,signal));
 identity=false;await assert.rejects(prepareBackendSecretMounts(scope,container,{DB_PASSWORD:'secret:api/db'},host,signal));
});
