import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileRuntimeOperation} from '../dist/server/delivery/runtime-reconcile.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
const operation={id:'op',status:'unknown',revision:4,requestedBy:'requester'};
function fixture(){let writes=0;const store={async get(s,d,id){assert.deepEqual(s,scope);assert.equal(d,'altair');assert.equal(id,'op');return operation;},async reconcile(s,d,id,rev,actor,status){writes++;assert.equal(rev,4);return {...operation,status};}};return {store,writes:()=>writes};}
test('late observation after deadline cannot settle the journal',async()=>{
 const f=fixture();let complete;
 const host={async authorize(){return true;},observe(_s,_o,signal){return new Promise(resolve=>{complete=()=>resolve('verified-success');signal.addEventListener('abort',()=>{}, {once:true});});}};
 assert.equal(await reconcileRuntimeOperation(f.store,scope,'altair',operation,'operator',host,5),null);
 complete();await Promise.resolve();assert.equal(f.writes(),0);
});
test('unknown or rejected observation never settles; verified result uses CAS',async()=>{
 const f=fixture(),host={async authorize(){return true;},async observe(){return 'unknown';}};
 assert.equal(await reconcileRuntimeOperation(f.store,scope,'altair',operation,'operator',host),null);
 assert.equal(await reconcileRuntimeOperation(f.store,scope,'altair',operation,'operator',{...host,async observe(){throw Error('provider error');}}),null);
 assert.equal(f.writes(),0);
 assert.equal((await reconcileRuntimeOperation(f.store,scope,'altair',operation,'operator',{...host,async observe(){return 'verified-success';}})).status,'succeeded');
 assert.equal(f.writes(),1);
});
