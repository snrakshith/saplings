import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {runtimeSchema} from '../dist/server/delivery/runtime-schema.js';
import {SqliteDeliveryOutbox} from '../dist/server/delivery/outbox.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'},other={...scope,tenantId:'two'};
const journalSql="INSERT INTO podium_runtime_operations(project_id,tenant_id,environment,id,domain,idem,digest,plan,status,revision,requested_by,created_at,updated_at) VALUES('alpha','one','test',?,'altair',?,'digest',?,'proposed',1,'editor',1,1)";
const eventSql="INSERT INTO podium_runtime_events(project_id,tenant_id,environment,id,revision,status,actor,at) VALUES('alpha','one','test',?,1,'proposed','editor',1)";
const plan=JSON.stringify({kind:'database',name:'db',spec:{engine:'postgres',plan:'dev'}});
test('journal and transactional outbox survive real process interruption, restart and stale-lease recovery',()=>{
 const dir=mkdtempSync(join(tmpdir(),'t01-recovery-')),file=join(dir,'journal.sqlite');
 let db;
 try{
  db=new DatabaseSync(file);db.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
  db.exec(runtimeSchema);
  db.exec('BEGIN IMMEDIATE');db.prepare(journalSql).run('committed','committed-idem',plan);db.prepare(eventSql).run('committed');db.exec('COMMIT');
  db.close();db=undefined;
  const child=spawnSync(process.execPath,['--input-type=module','-e',`import {DatabaseSync} from 'node:sqlite';const db=new DatabaseSync(process.argv[1]);db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');db.prepare(process.argv[2]).run('interrupted','interrupted-idem',process.argv[4]);db.prepare(process.argv[3]).run('interrupted');process.exit(19);`,file,journalSql,eventSql,plan],{encoding:'utf8',timeout:10000});
  assert.equal(child.status,19,child.stderr);assert.equal(child.signal,null);
  db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON');
  assert.deepEqual(db.prepare('SELECT id FROM podium_runtime_operations ORDER BY id').all().map(r=>r.id),['committed']);
  assert.deepEqual(db.prepare('SELECT resource_id FROM podium_delivery_outbox ORDER BY resource_id').all().map(r=>r.resource_id),['committed']);
  let now=1000;
  let outbox=new SqliteDeliveryOutbox(db,()=>now);const first=outbox.claim(scope);assert.ok(first);
  assert.equal(outbox.claim(other),null);db.close();db=undefined;now+=60001;
  db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON');outbox=new SqliteDeliveryOutbox(db,()=>now);
  const recovered=outbox.claim(scope);assert.ok(recovered);assert.equal(recovered.event.key,first.event.key);assert.notEqual(recovered.token,first.token);
  assert.equal(outbox.settle(scope,first.event.key,first.token,true),false);
  assert.equal(outbox.settle(other,recovered.event.key,recovered.token,true),false);
  assert.equal(outbox.settle(scope,recovered.event.key,recovered.token,true),true);assert.equal(outbox.claim(scope),null);
  assert.equal(db.prepare("SELECT state FROM podium_delivery_outbox").get().state,'delivered');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
