import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyPostgresDataClaims} from '../dist/server/altair/postgres-storage-evidence.js';
const expected={namespace:'pd-fixture',name:'db',clusterUid:'uid',instances:2,storageGiB:20};
const claim=(n,capacity='20Gi')=>({kind:'PersistentVolumeClaim',metadata:{name:'db-'+n,namespace:expected.namespace,labels:{'cnpg.io/cluster':'db','cnpg.io/pvcRole':'PG_DATA','cnpg.io/instanceName':'db-'+n},ownerReferences:[{apiVersion:'postgresql.cnpg.io/v1',kind:'Cluster',name:'db',uid:'uid'}]},spec:{volumeName:'pv-'+n,resources:{requests:{storage:'20Gi'}}},status:{phase:'Bound',capacity:{storage:capacity},conditions:[]}});
test('actual bound data claims require exact owner, all members, unique volumes and expanded capacity',()=>{
 assert.equal(verifyPostgresDataClaims({items:[claim(1),claim(2,'20480Mi')]},expected),true);
 assert.equal(verifyPostgresDataClaims({items:[claim(1),claim(2,'10Gi')]},expected),false);
 assert.equal(verifyPostgresDataClaims({items:[claim(1)]},expected),false);
 assert.equal(verifyPostgresDataClaims({items:[claim(1),claim(1)]},expected),false);
 const wrong=claim(2);wrong.metadata.ownerReferences[0].uid='foreign';
 assert.equal(verifyPostgresDataClaims({items:[claim(1),wrong]},expected),false);
});
test('pending filesystem expansion or a different namespace never verifies',()=>{
 const pending=claim(2);pending.status.conditions=[{type:'FileSystemResizePending',status:'True'}];
 assert.equal(verifyPostgresDataClaims({items:[claim(1),pending]},expected),false);
 pending.status.conditions=[];pending.metadata.namespace='foreign';
 assert.equal(verifyPostgresDataClaims({items:[claim(1),pending]},expected),false);
});
