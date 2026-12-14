import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {WebsiteStore} from '../dist/server/flow/website-store.js';
import {SqliteDeliveryOutbox,relayDeliveryEvent} from '../dist/server/delivery/outbox.js';
const s={projectId:'alpha',tenantId:'one',environment:'staging'};
test('website transition and outbox insertion are atomic, scoped, leased and retryable',async()=>{
 const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 let now=1000;
 try{
 const store=new WebsiteStore(db,()=>now),outbox=new SqliteDeliveryOutbox(db,()=>now);
 const plan={repository:'owner/repo',commit:'a'.repeat(40),framework:'vite'};
 const release=store.request(s,'editor','request-123456789',plan);
 assert.equal(store.request(s,'editor','request-123456789',plan).id,release.id);
 assert.equal(outbox.claim({...s,tenantId:'two'}),null);
 const first=outbox.claim(s);assert.equal(first.event.status,'awaiting-approval');assert.equal(outbox.claim(s),null);
 now+=60001;const recovered=outbox.claim(s);assert.equal(recovered.event.key,first.event.key);assert.notEqual(recovered.token,first.token);
 assert.equal(outbox.settle(s,first.event.key,first.token,true),false);
 assert.equal(outbox.settle(s,recovered.event.key,recovered.token,false),true);assert.equal(outbox.claim(s),null);
 now+=20001;let count=0;assert.equal(await relayDeliveryEvent(outbox,s,async(scope,event)=>{assert.deepEqual(scope,s);assert.equal(event.resourceId,release.id);count++;},new AbortController().signal),true);assert.equal(count,1);assert.equal(outbox.claim(s),null);
 db.exec("CREATE TRIGGER reject_outbox BEFORE INSERT ON podium_delivery_outbox BEGIN SELECT RAISE(ABORT,'outbox unavailable'); END;");
 assert.throws(()=>store.approve(s,release.id,'operator'));assert.equal(store.getRelease(s,release.id).status,'awaiting-approval');assert.equal(outbox.claim(s),null);
 db.exec('DROP TRIGGER reject_outbox');store.approve(s,release.id,'operator');assert.equal(outbox.claim(s).event.status,'queued');
 }finally{db.close();}
});
