import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {WebsiteStore} from '../dist/server/flow/website-store.js';
import {ingestGithubStaticPush} from '../dist/server/flow/github-static-source.js';
import {RuntimeOperationStore} from '../dist/server/delivery/runtime-store.js';
import {runtimeScheduler} from '../dist/server/delivery/runtime-scheduler.js';
const s={projectId:'alpha',tenantId:'one',environment:'staging'},other={...s,tenantId:'two'};
function dbFixture(){const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");return db;}
test('signed push creates replay-stable independent approval request',async()=>{
 const db=dbFixture();try{
 const store=new WebsiteStore(db),secret='s'.repeat(32),binding={scope:s,repository:'owner/repo',repositoryId:123,installationId:456,branch:'refs/heads/main',root:'.',output:'public'};
 const body=Buffer.from(JSON.stringify({repository:{id:123,full_name:'owner/repo'},installation:{id:456},ref:'refs/heads/main',deleted:false,after:'a'.repeat(40)}));
 const signature='sha256='+createHmac('sha256',secret).update(body).digest('hex');
 const input={body,signature,secret,binding,authorize:async()=>true,request:store.request.bind(store)};
 const first=await ingestGithubStaticPush(input),repeat=await ingestGithubStaticPush(input);
 assert.equal(first.id,repeat.id);assert.equal(first.status,'awaiting-approval');assert.equal(store.inventory(other).releases.length,0);
 await assert.rejects(ingestGithubStaticPush({...input,binding:{...binding,repositoryId:999}}));
 await assert.rejects(ingestGithubStaticPush({...input,signature:'sha256='+'0'.repeat(64)}));
 await assert.rejects(ingestGithubStaticPush({...input,authorize:async()=>false}));
 }finally{db.close();}
});
test('scheduler rotates across explicit scopes and never retries unknown work',async()=>{
 const db=dbFixture();try{
 const store=new RuntimeOperationStore(db),plan={kind:'database',name:'db',spec:{engine:'postgres',plan:'dev'}};
 for(const scope of [s,other]){const op=store.request(scope,'altair','editor','idempotency-key-12345',plan);store.transition(scope,'altair',op.id,1,'operator','approve');}
 const order=[],driver={async authorize(){return true;},async execute({scope}){order.push(scope.tenantId);return 'submitted';},async observe(){return 'unknown';}};
 const scheduler=runtimeScheduler(store,[{scope:s,domain:'altair',driver},{scope:other,domain:'altair',driver}],'fixture-worker');
 await scheduler.tick(1);await scheduler.tick(1);await scheduler.tick(2);
 assert.deepEqual(order,['one','two']);assert.equal(store.summary(s,'altair').unknown,1);
 }finally{db.close();}
});

test('unknown reconciliation requires independent provider observation and current revision',async()=>{
 const {reconcileRuntimeOperation}=await import('../dist/server/delivery/runtime-reconcile.js');
 const db=dbFixture();try{
 const store=new RuntimeOperationStore(db),plan={kind:'database',name:'db',spec:{engine:'postgres',plan:'dev'}};
 const op=store.request(s,'altair','editor','idempotency-key-12345',plan);store.transition(s,'altair',op.id,1,'operator','approve');
 const claim=store.claim(s,'altair','worker');const unknown=store.settle(s,'altair',op.id,claim.token,'worker','unknown');
 const host={async authorize(){return true;},async observe(){return 'unknown';}};
 assert.equal(await reconcileRuntimeOperation(store,s,'altair',unknown,'operator',host),null);
 await assert.rejects(reconcileRuntimeOperation(store,s,'altair',unknown,'editor',host));
 const settled=await reconcileRuntimeOperation(store,s,'altair',unknown,'operator',{...host,async observe(){return 'verified-success';}});
 assert.equal(settled.status,'succeeded');assert.equal(settled.outcome,'reconciled-succeeded');
 assert.equal(await reconcileRuntimeOperation(store,s,'altair',unknown,'operator',host),null);
 }finally{db.close();}
});
