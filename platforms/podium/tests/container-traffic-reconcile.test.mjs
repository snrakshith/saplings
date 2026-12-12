import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {SqliteContainerTrafficSelection} from '../dist/server/flow/container-traffic-journal.js';
import {reconcileContainerTraffic} from '../dist/server/flow/container-traffic-reconcile.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},signal=new AbortController().signal;
test('traffic reconciliation independently observes promotion, rollback and holds uncertain dispatch',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
  const store=new SqliteContainerTrafficSelection(db);
  let route={operationId:null,version:'0'},writes=0,healthy=true,unknown=false;
  const port={async load(_s,id){return {id,status:'succeeded',plan:{kind:'container',name:'app'}};},async authorize(s){return s.tenantId==='one';},async healthy(){return healthy;},
   async observe(){return {...route};},async dispatch(_i,write){await write();return unknown?'unknown':'submitted';},
   async apply(i){assert.equal(i.version,route.version);writes++;route={operationId:i.selection.operationId,version:String(writes)};}
  };
  assert.equal(store.select(scope,'app',0,'release-a',null),true);
  assert.equal(await reconcileContainerTraffic(store,port,scope,'app',signal),'verified');
  assert.equal(await reconcileContainerTraffic(store,port,scope,'app',signal),'verified');assert.equal(writes,1);
  assert.equal(store.select(scope,'app',1,'release-b','release-a'),true);
  healthy=false;assert.equal(await reconcileContainerTraffic(store,port,scope,'app',signal),'unknown');assert.equal(writes,1);
  healthy=true;assert.equal(await reconcileContainerTraffic(store,port,scope,'app',signal),'verified');
  assert.equal(store.select(scope,'app',2,'release-a','release-b'),true);
  unknown=true;assert.equal(await reconcileContainerTraffic(store,port,scope,'app',signal),'unknown');assert.equal(writes,3);
  assert.equal(await reconcileContainerTraffic(store,port,scope,'app',signal),'verified');assert.equal(writes,3);
  assert.equal(await reconcileContainerTraffic(store,port,{...scope,tenantId:'two'},'app',signal),'unknown');
 }finally{db.close();}
});
