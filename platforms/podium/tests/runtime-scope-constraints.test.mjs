import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {RuntimeOperationStore} from '../dist/server/delivery/runtime-store.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'};
test('database-level lifecycle identity refuses cross-scope targets and mutable plans',()=>{
 const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 try{
 const store=new RuntimeOperationStore(db),op=store.request(scope,'altair','editor','scope-123456789012',{kind:'database',name:'db',spec:{engine:'postgres',plan:'dev'}});
 store.transition(scope,'altair',op.id,1,'operator','approve');const claim=store.claim(scope,'altair','worker');store.settle(scope,'altair',op.id,claim.token,'worker','succeeded');
 const backup={kind:'backup',name:'backup',spec:{resourceId:op.id,retentionDays:7,encryptionRef:'secret:backup/key'}};
 assert.throws(()=>store.request(other,'altair','editor','scope-234567890123',backup));
 const good=store.request(scope,'altair','editor','scope-345678901234',backup);assert.equal(good.status,'proposed');
 const sql="INSERT INTO podium_runtime_operations(project_id,tenant_id,environment,id,domain,idem,digest,plan,status,revision,requested_by,created_at,updated_at) VALUES('alpha',?,'staging',?,'altair',?,'digest',?,'proposed',1,'editor',1,1)";
 assert.throws(()=>db.prepare(sql).run('two','cross','scope-456789012345',JSON.stringify(backup)),/Scoped verified database required/);
 assert.throws(()=>db.prepare(sql).run('one','wrong-backup','scope-567890123456',JSON.stringify({kind:'restore',name:'restore',spec:{resourceId:op.id,backupId:good.id,targetName:'restore'}})),/Scoped verified backup required/);
 assert.throws(()=>db.prepare("UPDATE podium_runtime_operations SET tenant_id='two' WHERE id=?").run(op.id),/immutable/);
 assert.throws(()=>db.prepare('DELETE FROM podium_runtime_operations WHERE id=?').run(op.id),/referenced/);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{db.close();}
});
