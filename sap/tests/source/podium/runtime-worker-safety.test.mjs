import test from 'node:test';
import assert from 'node:assert/strict';
import {runRuntimeOperation} from '../dist/server/delivery/runtime-worker.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
function fixture(){
 const operation={id:'op',status:'running'},calls={heartbeats:0,executes:0,observes:0,settles:[]};
 const store={async claim(){return {operation,token:'fence'};},async heartbeat(){calls.heartbeats++;return true;},async settle(_s,_d,_id,_token,_w,status){calls.settles.push(status);return {...operation,status};}};
 const driver={async authorize(){return true;},async execute(){calls.executes++;return 'submitted';},async observe(){calls.observes++;return 'verified';}};
 const run=signal=>runRuntimeOperation(store,scope,'flow','worker',driver,signal);
 return {store,driver,calls,run};
}
test('runtime worker refreshes fencing before dispatch and observation',async()=>{
 const {store,calls,run}=fixture();store.heartbeat=async()=>{calls.heartbeats++;return false;};
 assert.equal((await run()).status,'unknown');assert.equal(calls.executes,0);assert.deepEqual(calls.settles,['unknown']);
 const next=fixture();assert.equal((await next.run()).status,'succeeded');assert.equal(next.calls.heartbeats,3);
});
test('runtime worker cannot settle success after cancellation or revoked observation grant',async()=>{
 const first=fixture(),controller=new AbortController();first.driver.observe=async()=>{controller.abort();return 'verified';};
 assert.equal((await first.run(controller.signal)).status,'unknown');
 const second=fixture();let authorizations=0;second.driver.authorize=async()=>++authorizations===1;
 assert.equal((await second.run()).status,'unknown');
});
test('runtime worker never repeats ambiguous durable settlement or provider dispatch',async()=>{
 const {store,calls,run}=fixture();store.settle=async(...args)=>{calls.settles.push(args[5]);throw Error('ambiguous commit');};
 await assert.rejects(run(),/reconcile before redispatch/);assert.equal(calls.executes,1);assert.deepEqual(calls.settles,['succeeded']);
 const next=fixture();next.driver.execute=async()=>{throw Error('network error after possible write');};
 assert.equal((await next.run()).status,'unknown');assert.deepEqual(next.calls.settles,['unknown']);
});
