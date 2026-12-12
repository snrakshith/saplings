import test from 'node:test';
import assert from 'node:assert/strict';
import {runtimeReservations,enforceRuntimeQuota,runtimeQuotaLimits} from '../dist/server/delivery/runtime-quota.js';
const container=(name,replicas=20)=>({kind:'container',name,spec:{target:'ecs',cpu:4096,memoryMiB:16384,maxReplicas:replicas}});
const record=(id,plan,status='succeeded')=>({id,plan,status});
test('successful and unknown resources reserve maximum capacity; cancelled and failed do not',()=>{
 const existing=[record('a',container('api')),record('b',container('api',1),'unknown'),record('c',container('cancel'),'cancelled'),record('d',container('failed'),'failed')];
 assert.equal(runtimeReservations(existing).cpuUnits,runtimeQuotaLimits.cpuUnits);
 assert.throws(()=>enforceRuntimeQuota(existing,container('other',1)),/quota exceeded/);
 assert.doesNotThrow(()=>enforceRuntimeQuota(existing,container('api',1)));
 assert.throws(()=>enforceRuntimeQuota(existing,{...container('api'),spec:{...container('api').spec,target:'eks'}}),/quota exceeded/);
});
test('database reserves replicated storage and expansion; restores reserve new capacity',()=>{
 const db={kind:'database',name:'db',spec:{engine:'postgres',plan:'critical',storageGiB:100}};
 const resize={kind:'resize',name:'expand',spec:{resourceId:'db-id',storageGiB:200}};
 const restore={kind:'restore',name:'restore',spec:{targetName:'restored'}};
 const rows=[record('db-id',db),record('resize-id',resize,'unknown'),record('restore-id',restore,'proposed')];
 assert.equal(runtimeReservations(rows).storageGiB,1200);
 assert.doesNotThrow(()=>enforceRuntimeQuota(rows,{...db,name:'another',spec:{...db.spec,storageGiB:200}}));
 assert.throws(()=>enforceRuntimeQuota([...rows,record('extra',{...db,name:'another',spec:{...db.spec,storageGiB:200}})],{...db,name:'third'}),/quota exceeded/);
});
test('mobile and scheduled job ceilings do not count cancelled operations',()=>{
 const mobile={kind:'mobile',name:'app',spec:{}};
 const active=Array.from({length:10},(_,i)=>record(String(i),mobile,'unknown'));
 assert.throws(()=>enforceRuntimeQuota(active,mobile),/mobileBuilds/);
 assert.doesNotThrow(()=>enforceRuntimeQuota(active.map(r=>({...r,status:'cancelled'})),mobile));
 const jobs=Array.from({length:20},(_,i)=>record(String(i),{kind:'scheduled-job',name:'job-'+i,spec:{}}));
 assert.throws(()=>enforceRuntimeQuota(jobs,{kind:'scheduled-job',name:'new',spec:{}}),/scheduledJobs/);
});
