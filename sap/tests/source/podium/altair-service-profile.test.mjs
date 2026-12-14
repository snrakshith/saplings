import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {altairServiceInput,decodeAltairService,sameAltairService,sqliteAltairServiceSchema} from '../dist/server/altair/service-profile.js';
test('canonical service metadata is normalized, immutable and rejects invalid identifiers',()=>{
 const profile=altairServiceInput({id:'orders',name:' Orders ',repository:'Owner/Orders'});
 assert.deepEqual(profile,{id:'orders',name:'Orders',repository:'owner/orders'});
 assert.equal(sameAltairService(decodeAltairService({profile:JSON.stringify(profile),created_at:1,created_by:'editor'}),profile),true);
 for(const invalid of [{...profile,id:'../other'},{...profile,repository:'https://example.org/x'},{...profile,extra:'x'},{...profile,name:' '}])assert.throws(()=>altairServiceInput(invalid));
});
test('SQLite service schema enforces scope, stable identity and canonical profile id',()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
  db.exec(sqliteAltairServiceSchema);
  const insert=db.prepare('INSERT INTO podium_altair_services VALUES(?,?,?,?,?,?,?)');
  const profile=JSON.stringify({id:'orders',name:'Orders',repository:'owner/orders'});
  insert.run('alpha','one','test','orders',profile,1,'editor');
  insert.run('alpha','two','test','orders',profile,1,'editor');
  assert.equal(db.prepare("SELECT count(*) AS n FROM podium_altair_services WHERE project_id='alpha' AND tenant_id='one' AND environment='test'").get().n,1);
  assert.throws(()=>insert.run('alpha','three','test','orders',profile,1,'editor'),/FOREIGN KEY/);
  assert.throws(()=>insert.run('alpha','one','production','different',profile,1,'editor'),/CHECK/);
  assert.throws(()=>insert.run('alpha','one','test','empty','{}',1,'editor'),/CHECK/);
  assert.throws(()=>db.exec("UPDATE podium_altair_services SET created_by='other'"),/immutable/);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{db.close();}
});
