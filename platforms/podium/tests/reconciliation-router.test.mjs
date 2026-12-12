import test from 'node:test';
import assert from 'node:assert/strict';
import {createReconciliationRouter,readOnlyDriverProfile} from '../dist/server/delivery/reconciliation-router.js';
import {reconcileRuntimeOperation} from '../dist/server/delivery/runtime-reconcile.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'};
const op={id:'operation',status:'unknown',revision:3,requestedBy:'editor',plan:{kind:'database',name:'db',spec:{engine:'mongodb'}}};
test('explicit provider registry routes only exact configured observers and never dispatches',async()=>{
 let observations=0,settlements=0;
 const profile=readOnlyDriverProfile({async observe({scope:s}){observations++;return s.tenantId==='one'?'verified':'unknown';}},async(s,_op,actor)=>s.tenantId==='one'&&actor==='operator');
 const registry=createReconciliationRouter({'database:mongodb':profile});
 assert.equal(registry.profile({...op,plan:{...op.plan,spec:{engine:'postgres'}}}),undefined);
 assert.throws(()=>createReconciliationRouter({'database:other':profile}));
 const store={async get(){return op;},async reconcile(_s,d,id,rev,actor,status){settlements++;assert.deepEqual([d,id,rev,actor,status],['altair','operation',3,'operator','succeeded']);return {...op,status};}};
 await assert.rejects(reconcileRuntimeOperation(store,other,'altair',op,'operator',registry.profile(op)));
 assert.equal(observations,0);
 await assert.rejects(reconcileRuntimeOperation(store,scope,'altair',op,'editor',registry.profile(op)));
 assert.equal((await reconcileRuntimeOperation(store,scope,'altair',op,'operator',registry.profile(op))).status,'succeeded');
 assert.equal(observations,1);assert.equal(settlements,1);
});
test('unverified observation never becomes a no-write outcome',async()=>{
 const profile=readOnlyDriverProfile({async observe(){return 'unknown';}},async()=>true);
 assert.equal(await profile.observe(scope,op,new AbortController().signal),'unknown');
 const stop=new AbortController();stop.abort();
 assert.equal(await profile.observe(scope,op,stop.signal),'unknown');
});
