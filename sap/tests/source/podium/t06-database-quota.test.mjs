import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {RuntimeOperationStore} from '../dist/server/delivery/runtime-store.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'}, other={...scope,tenantId:'two'};
const plan=name=>({kind:'database',name,spec:{engine:'postgres',plan:'critical',storageGiB:200}});
const kafka=name=>({kind:'database',name,spec:{engine:'kafka',plan:'critical',partitions:12,replicas:3,retentionHours:24}});
test('canonical SQLite admission enforces replicated database storage, scope, idempotency and cancellation',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 try{
  const store=new RuntimeOperationStore(db);
  const first=store.request(scope,'altair','editor','t06-storage-key-0001',plan('db-one'));
  assert.equal(store.request(scope,'altair','editor','t06-storage-key-0001',plan('db-one')).id,first.id);
  store.request(scope,'altair','editor','t06-storage-key-0002',plan('db-two'));
  store.request(scope,'altair','editor','t06-storage-key-0003',plan('db-three'));
  assert.throws(()=>store.request(scope,'altair','editor','t06-storage-key-0004',plan('db-four')),/quota exceeded/);
  assert.doesNotThrow(()=>store.request(other,'altair','editor','t06-storage-key-0004',plan('db-four')));
  store.transition(scope,'altair',first.id,1,'operator','cancel');
  assert.doesNotThrow(()=>store.request(scope,'altair','editor','t06-storage-key-0004',plan('db-four')));
  for(let i=0;i<3;i++)store.request(scope,'altair','editor','t06-kafka-key-000'+i,kafka('topic-'+i));
  assert.throws(()=>store.request(scope,'altair','editor','t06-kafka-key-0004',kafka('topic-four')),/quota exceeded/);
 }finally{db.close();}
});
