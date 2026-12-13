import test from 'node:test';
import assert from 'node:assert/strict';
import {searchTenantTools,tenantTabs} from '../src/web/tenants/workspace/workspace-navigation.ts';
import {operationVolume} from '../src/web/services/delivery/operation-volume.ts';
test('navigation search preserves all canonical destinations and active selection',()=>{
 assert.deepEqual(searchTenantTools('').flatMap(g=>g.tools),tenantTabs);
 assert.deepEqual(searchTenantTools('  DELIVERY ').flatMap(g=>g.tools),['Flow','Altair']);
 assert.deepEqual(searchTenantTools('absent','Flow').flatMap(g=>g.tools),['Flow']);
 assert.deepEqual(searchTenantTools('absent'),[]);
});
test('operation volumes aggregate all kinds and retain explicit zero states',()=>{
 const rows=operationVolume([{kind:'mobile',status:'failed',count:2},{kind:'container',status:'failed',count:3},{kind:'mobile',status:'unknown',count:1}]);
 assert.equal(rows.length,7);assert.equal(rows.find(r=>r.label==='failed').value,5);assert.equal(rows.find(r=>r.label==='unknown').value,1);
 assert.equal(rows.find(r=>r.label==='running').value,0);assert.equal(operationVolume([]).reduce((n,r)=>n+r.value,0),0);
});

import {selectObservedResources,observedMetricValues,observationCounts} from '../src/web/services/delivery/observation-view.ts';
const observed=[
 {operationId:'11111111-1111-1111-1111-111111111111',name:'Frontend',kind:'container',state:'ready',cpuPercent:0,memoryMiB:null,storageGiB:1},
 {operationId:'22222222-2222-2222-2222-222222222222',name:'Database',kind:'database',state:'degraded',cpuPercent:42,memoryMiB:256,storageGiB:null},
 {operationId:'33333333-3333-3333-3333-333333333333',name:'Worker',kind:'container',state:'unknown',cpuPercent:null,memoryMiB:null,storageGiB:null},
];
test('observed inventory combines state and normalized name, kind and ID searches without mutating the snapshot',()=>{
 assert.deepEqual(selectObservedResources(observed,' CONTAINER ','all'),[observed[0],observed[2]]);
 assert.deepEqual(selectObservedResources(observed,'database','ready'),[]);
 assert.deepEqual(selectObservedResources(observed,'22222222','degraded'),[observed[1]]);
 assert.deepEqual(selectObservedResources(observed,'','all'),observed);
 assert.equal(observed.length,3);
});
test('filtered metric chart preserves zero, excludes unreported values and keeps snapshot counts explicit',()=>{
 assert.deepEqual(observedMetricValues(selectObservedResources(observed,'container','all'),'cpuPercent'),[{label:'Frontend (11111111)',value:0}]);
 assert.deepEqual(observedMetricValues(observed,'memoryMiB'),[{label:'Database (22222222)',value:256}]);
 assert.deepEqual(observationCounts(observed).map(row=>row.count),[1,1,0,0,1]);
 assert.deepEqual(observedMetricValues([],'cpuPercent'),[]);
});
