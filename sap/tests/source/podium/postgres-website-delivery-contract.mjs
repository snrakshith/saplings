/** Host-supplied disposable PostgreSQL pools only. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {artifactManifest} from '../dist/server/flow/website-plan.js';
import { migratePostgres } from '../dist/server/persistence/postgres/postgres-repository.js';
import { PostgresWebsiteRepository } from '../dist/server/persistence/postgres/postgres-website-repository.js';
import { PostgresWebsiteAwsJournal } from '../dist/server/persistence/postgres/postgres-website-aws-journal.js';
export async function runWebsitePostgresContract(pool,peerPool=pool) {
 await migratePostgres(pool);
 const project='flow-'+randomUUID(), scope={projectId:project,tenantId:'one',environment:'staging'}, other={...scope,tenantId:'two'};
 const a=new PostgresWebsiteRepository(pool), b=new PostgresWebsiteRepository(peerPool);
 try {
 await pool.query('INSERT INTO console_pg_projects(id,name) VALUES($1,$2)',[project,'Flow fixture']);
 for(const tenant of ['one','two']) await pool.query("INSERT INTO console_pg_tenants(project_id,id,name,config) VALUES($1,$2,$2,'{}'::jsonb)",[project,tenant]);
 const plan={repository:'owner/repo',commit:'a'.repeat(40),framework:'vite'};
 const [first,repeat]=await Promise.all([a.request(scope,'editor','fixture-request-12345',plan),b.request(scope,'editor','fixture-request-12345',plan)]);
 assert.equal(first.id,repeat.id);
 assert.deepEqual((await b.inventory(scope,{status:'awaiting-approval'})).releases.map(r=>r.id),[first.id]);
 assert.deepEqual((await b.inventory(other,{status:'awaiting-approval'})).releases,[]);
 await assert.rejects(b.inventory(scope,{cursor:'invalid'}));
 assert.equal((await b.getRelease(scope,first.id)).id,first.id);
 for(const foreign of [other,{...scope,environment:'production'},{...scope,projectId:'foreign-'+randomUUID()}]){
  await assert.rejects(b.getRelease(foreign,first.id));
  await assert.rejects(b.history(foreign,first.id));
  await assert.rejects(b.approve(foreign,first.id,'operator'));
  assert.deepEqual((await b.inventory(foreign)).releases,[]);
 }
 assert.equal((await b.getRelease(scope,first.id)).status,'awaiting-approval');
 assert.equal((await a.inventory(other)).releases.length,0);
 await assert.rejects(a.approve(scope,first.id,'editor'));
 await a.approve(scope,first.id,'operator');
 const claims=await Promise.all([a.claim(scope),b.claim(scope)]), winner=claims.find(Boolean);
 assert.equal(claims.filter(Boolean).length,1);
 await pool.query('UPDATE console_pg_website_releases SET lease_until=0 WHERE project_id=$1',[project]);
 const recovered=await b.claim(scope);assert.ok(recovered);
 await assert.rejects(a.finish(scope,first.id,winner.token,[{path:'index.html',bytes:1,sha256:'b'.repeat(64)}]));
 assert.equal(await b.heartbeat(scope,first.id,recovered.token),true);
 await b.recordBuildStage(scope,first.id,recovered.token,'build-started');await a.recordBuildStage(scope,first.id,recovered.token,'build-started');await assert.rejects(a.recordBuildStage(scope,first.id,winner.token,'build-completed'));
 await b.finish(scope,first.id,recovered.token,[{path:'index.html',bytes:1,sha256:'b'.repeat(64)}]);
 assert.equal((await a.selectRelease(scope,first.id,0,'operator')).revision,1);
 await assert.rejects(b.selectRelease(scope,first.id,0,'operator'));
 assert.equal((await b.selectedRelease(scope)).id,first.id);
 assert.equal(await b.selectedRelease(other),null);
 const history=await b.history(scope,first.id);
 assert.deepEqual(history.events.map(e=>[e.status,e.attempt]),[['awaiting-approval',0],['queued',0],['running',1],['running',2],['ready',2]]);
 assert.equal(history.promotions[0].revision,1);
 assert.deepEqual(history.buildLogs.map(l=>[l.attempt,l.stage]),[[2,'build-started']]);
 await assert.rejects(b.history(other,first.id));
 const preview='pr-19',p=await a.request(scope,'editor','fixture-preview-12345',{...plan,preview});await a.approve(scope,p.id,'operator');const pc=await b.claim(scope);
 const files=[{path:'index.html',bytes:1,sha256:'b'.repeat(64)}];await b.finish(scope,p.id,pc.token,files,'flow/'+p.id+'/'+pc.token+'/'+artifactManifest(files).digest+'/');
 assert.equal((await a.selectPreview(scope,p.id,0,'operator')).revision,1);
 await assert.rejects(b.selectPreview(scope,p.id,0,'operator'));assert.equal((await b.selectedPreview(scope,preview)).id,p.id);assert.equal(await b.selectedPreview(other,preview),null);
 assert.equal((await b.retirePreview(scope,preview)).revision,2);assert.equal((await a.retirePreview(scope,preview)).revision,2);assert.equal(await a.selectedPreview(scope,preview),null);await assert.rejects(a.request(scope,'editor','fixture-preview-99999',{...plan,preview}));
 const domain='fixture-'+randomUUID()+'.example.org';
 await a.requestDomain(scope,domain);await b.requestDomain(other,domain);
 await a.verifyDomain(scope,domain,async()=>true);
 await assert.rejects(b.verifyDomain(other,domain,async()=>true));
 const ja=new PostgresWebsiteAwsJournal(pool),jb=new PostgresWebsiteAwsJournal(peerPool),input={scope,domain,operationId:'fixture-dispatch-12345',signal:new AbortController().signal},fingerprint='a'.repeat(64);
 assert.equal(await jb.claim({...input,scope:other},'dns',fingerprint),false);
 const dispatchClaims=await Promise.all([ja.claim(input,'dns',fingerprint),jb.claim(input,'dns',fingerprint)]);
 assert.equal(dispatchClaims.filter(Boolean).length,1);
 assert.equal(await ja.settle(input,'dns','b'.repeat(64),null),false);
 assert.equal(await jb.settle(input,'dns',fingerprint,null),true);
 assert.equal((await ja.get(input,'dns')).state,'unknown');
 assert.deepEqual((await a.inventory(scope)).domains.find(d=>d.domain===domain).dispatch,[{action:'dns',state:'unknown',count:1}]);
 assert.deepEqual((await b.inventory(other)).domains.find(d=>d.domain===domain).dispatch,[]);
 assert.equal(await jb.claim(input,'dns',fingerprint),false);
 } finally {
 for(const table of ['console_pg_website_preview_lifecycle','console_pg_website_aws_dispatch','console_pg_delivery_outbox','console_pg_website_previews','console_pg_website_promotions','console_pg_website_targets','console_pg_website_releases','console_pg_website_domains','console_pg_tenants'])
  await pool.query('DELETE FROM '+table+' WHERE project_id=$1',[project]);
 await pool.query('DELETE FROM console_pg_projects WHERE id=$1',[project]);
 }
}
