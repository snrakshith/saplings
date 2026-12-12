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
