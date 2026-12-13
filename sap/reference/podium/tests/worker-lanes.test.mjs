import test from 'node:test';
import assert from 'node:assert/strict';
import {runWorkerLanes} from '../dist/server/delivery/worker-lanes.js';
test('slow Flow does not block Altair or outbox and shutdown drains active ticks',async()=>{
 const stop=new AbortController(),seen=[],inflight=new Set();
 await runWorkerLanes([
  {name:'flow',async tick(signal){inflight.add('flow');seen.push('flow');await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));inflight.delete('flow');}},
  {name:'altair',async tick(){seen.push('altair');}},
  {name:'outbox',async tick(){seen.push('outbox');stop.abort();}}
 ],stop.signal,250);
 assert.deepEqual(seen,['flow','altair','outbox']);assert.equal(inflight.size,0);
});
test('a failed lane cannot stop peers and duplicate lanes are rejected',async()=>{
 const stop=new AbortController(),errors=[];
 await runWorkerLanes([{name:'website',async tick(){throw Error('private data');}},{name:'outbox',async tick(){stop.abort();}}],stop.signal,250,name=>errors.push(name));
 assert.deepEqual(errors,['website']);
 await assert.rejects(runWorkerLanes([{name:'flow',async tick(){}},{name:'flow',async tick(){}}],stop.signal,250));
});
test('pre-aborted worker never dispatches',async()=>{
 const stop=new AbortController();stop.abort();let calls=0;
 await runWorkerLanes([{name:'flow',async tick(){calls++;}}],stop.signal,250);assert.equal(calls,0);
});
