import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'vitest';
import { createRemoteConfig } from '../packages/remote-config/dist/index.js';
import { createConfigReader, createScopedConfigReader } from '../packages/remote-config/dist/browser.js';

const scope = {tenantId:'alpha',projectId:'app',environment:'production'};
const author = {...scope,actorId:'author',permissions:['config:read','config:edit']};
const reviewer = {...scope,actorId:'reviewer',permissions:['config:read','config:review']};
const foreign = {...author,tenantId:'beta'};
const schema = (version=1, fields={enabled:{type:'boolean',required:true}}) => ({version,owner:'platform',namespace:'private',fields});
const policy = (percentage=50,rules=[]) => ({enabled:true,percentage,minimumVersion:'1.0.0',rules});
function sqlite(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS records(tenant TEXT,collection TEXT,id TEXT,value TEXT,PRIMARY KEY(tenant,collection,id));');
  const tx = {
    async get(tenant,collection,id) {const row=db.prepare('SELECT value FROM records WHERE tenant=? AND collection=? AND id=?').get(tenant,collection,id);return row?JSON.parse(row.value):undefined;},
    async put(tenant,collection,record) {db.prepare('INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(tenant,collection,id) DO UPDATE SET value=excluded.value').run(tenant,collection,record.id,JSON.stringify(record));},
  };
  let queue=Promise.resolve();
  return {...tx, transaction(_tenant,run) {const task=queue.then(async()=>{db.exec('BEGIN IMMEDIATE');try {const result=await run(tx);db.exec('COMMIT');return result;} catch(error){db.exec('ROLLBACK');throw error;}});queue=task.catch(()=>{});return task;},close:()=>db.close()};
}
function service(store, s=schema()) {
  return createRemoteConfig({store,publicTenantId:'public-app',definitions:{
    feature:{audience:'signed-in',schema:s,validate:()=>true},
    welcome:{audience:'public',schema:{...s,namespace:'public'},validate:()=>true},
    rollout:{audience:'signed-in',validate:()=>true},
  }});
}
async function fixture(run) {
  const dir=mkdtempSync(join(tmpdir(),'config-governance-'));const file=join(dir,'store.sqlite');const store=sqlite(file);
  try {await run(service(store),store,file);} finally {store.close();rmSync(dir,{recursive:true,force:true});}
}
async function publish(config,key,value,expected=0) {const draft=await config.saveDraft(author,key,value,expected);await config.submit(author,key,draft.number);return config.approve(reviewer,key,draft.number);}

test('IDP-08-011 namespace and owner registry is audience scoped',()=>fixture(async(c,store)=>{
  assert.equal(c.describe(author,'feature').schema.owner,'platform');assert.equal(c.describe(author,'feature').schema.namespace,'private');
  assert.throws(()=>c.describe(author,'welcome'),/project-level/);
  assert.equal(c.describe({...author,tenantId:'public-app'},'welcome').schema.namespace,'public');
  assert.throws(()=>service(store,{...schema(),namespace:'public'}),/metadata/);
  const descriptor=c.describe(author,'feature');descriptor.schema.fields.enabled.type='string';
  await assert.rejects(c.saveDraft(author,'feature',{enabled:'yes'},0),/Expected boolean/);
}));
test('IDP-08-012 draft captures schema revision across restart',()=>fixture(async(c,_store,file)=>{
  const d=await c.saveDraft(author,'feature',{enabled:true},0);assert.equal(d.schema.version,1);
  const reopened=sqlite(file);try{assert.equal((await service(reopened).history(author,'feature')).versions[0].schema.version,1);}finally{reopened.close();}
}));
test('IDP-08-013 breaking changes and stale schema blocked before publication',()=>fixture(async(c,store)=>{
  await publish(c,'feature',{enabled:true});
  await assert.rejects(service(store,schema(2,{enabled:{type:'string',required:true}})).saveDraft(author,'feature',{enabled:'yes'},1),/Breaking field/);
  const additive=service(store,schema(2,{enabled:{type:'boolean',required:true},label:{type:'string',required:false}}));
  const draft=await additive.saveDraft(author,'feature',{enabled:false},1);await additive.submit(author,'feature',draft.number);
  await assert.rejects(c.approve(reviewer,'feature',draft.number),/schema changed/);await additive.approve(reviewer,'feature',draft.number);
}));
test('IDP-08-015 search is authorized and returns only matching key paths',()=>fixture(async(c)=>{
  const d=await c.saveDraft(author,'rollout',{feature:{enabled:true},label:'not a result'},0);
  assert.deepEqual(await c.search(author,'rollout',d.number,'enable'),[['feature','enabled']]);
  await assert.rejects(c.search(foreign,'rollout',d.number,'enable'),/missing/);
  await assert.rejects(c.search({...author,permissions:[]},'rollout',d.number,'enable'),/denied/);
}));
test('IDP-08-023 deterministic bounded percentage and minimum version',()=>fixture(async(c)=>{
  for(const p of [0,100]) {const d=await c.saveDraft(author,'rollout',policy(p),p===0?0:1);assert.equal((await c.previewRollout(author,'rollout',d.number,'subject','1.0.0',{})).enabled,p===100);}
  assert.equal((await c.previewRollout(author,'rollout',2,'subject','0.9.0',{})).enabled,false);
  const d=await c.saveDraft(author,'rollout',policy(101),2);await assert.rejects(c.previewRollout(author,'rollout',d.number,'subject','1.0.0',{}),/Invalid rollout/);
}));
test('IDP-08-025 preview fixture traits is read-only and rejects invalid rules',()=>fixture(async(c)=>{
  const d=await c.saveDraft(author,'rollout',policy(0,[{attribute:'plan',equals:'pro',effect:'allow'}]),0);
  assert.equal((await c.previewRollout(author,'rollout',d.number,'subject','1.0.0',{plan:'pro'})).enabled,true);
  assert.equal((await c.previewRollout(author,'rollout',d.number,'subject','1.0.0',{plan:'free'})).enabled,false);
  assert.equal((await c.history(author,'rollout')).latest,1);assert.equal((await c.history(author,'rollout')).published,null);
  const invalid=await c.saveDraft(author,'rollout',policy(0,[{attribute:'plan',equals:'pro',effect:'skip'}]),1);
  await assert.rejects(c.previewRollout(author,'rollout',invalid.number,'subject','1.0.0',{}),/Invalid targeting/);
}));
test('IDP-08-026 deny wins over allow and 100 percent rollout',()=>fixture(async(c)=>{
  const d=await c.saveDraft(author,'rollout',policy(100,[{attribute:'plan',equals:'pro',effect:'allow'},{attribute:'blocked',equals:true,effect:'deny'}]),0);
  assert.deepEqual(await c.previewRollout(author,'rollout',d.number,'subject','1.0.0',{plan:'pro',blocked:true}),{enabled:false,reason:'deny-rule'});
}));
test('IDP-08-035 native and opt-in browser flag readers use safe defaults on offline revalidation',async()=>{
  let offline=false;const fallback={enabled:false};
  const load=async()=>{if(offline)throw Error('offline');return {enabled:true};};
  const native=createScopedConfigReader({fallback,load,parse:v=>v});
  const browser=createConfigReader('/api/config/flag',fallback,{failClosed:true,fetch:async()=>Response.json({value:await load()})});
  assert.equal((await native.read(true)).enabled,true);assert.equal((await browser.read(0,{force:true})).enabled,true);
  offline=true;assert.equal((await native.read(true)).enabled,false);assert.equal((await browser.read(1,{force:true})).enabled,false);
});
test('IDP-08-036 browser ETag and refresh expiry are deterministic',async()=>{
  const calls=[];const fallback={enabled:false};const reader=createConfigReader('/api/config/flag',fallback,{refreshMs:10,fetch:async(_url,options)=>{calls.push(options.headers);return calls.length===1?Response.json({value:{enabled:true}},{headers:{etag:'"one"'}}):new Response(null,{status:304});}});
  assert.equal((await reader.read(100)).enabled,true);await reader.read(109);assert.equal(calls.length,1);
  assert.equal((await reader.read(110)).enabled,true);assert.deepEqual(calls[1],{'If-None-Match':'"one"'});reader.reset();await reader.read(111);assert.deepEqual(calls[2],{});
});
test('IDP-08-038 immutable published history traverses bounded pages',()=>fixture(async(c)=>{
  for(let n=1;n<=52;n++)await publish(c,'feature',{enabled:n%2===0},n-1);
  let page=await c.history(author,'feature');const numbers=[];for(;;){assert.ok(page.versions.length<=25);numbers.push(...page.versions.map(x=>x.number));if(!page.next)break;page=await c.history(author,'feature',page.next);}
  assert.deepEqual(numbers,Array.from({length:52},(_,i)=>52-i));assert.equal((await c.history(author,'feature',2)).versions[0].value.enabled,false);
  await assert.rejects(c.reject(reviewer,'feature',52),/eligible/);
}));
test('IDP-08-040 export and import review validate exact scope, digest and content without publishing',()=>fixture(async(c)=>{
  await publish(c,'feature',{enabled:true});const snapshot=await c.exportRevision(author,'feature',1);
  assert.equal(c.reviewImport(author,'feature',snapshot).requiresReview,true);
  assert.throws(()=>c.reviewImport(foreign,'feature',snapshot),/scope or digest/);
  assert.throws(()=>c.reviewImport(author,'feature',{...snapshot,value:{enabled:false}}),/scope or digest/);
  assert.throws(()=>c.reviewImport(reviewer,'feature',snapshot),/denied/);
  assert.equal((await c.history(author,'feature')).latest,1);
}));
test('IDP-08-041 sensitive nested field or token denied before persistence',()=>fixture(async(c)=>{
  await assert.rejects(c.saveDraft(author,'rollout',{nested:{apiKey:'fake'}},0),/Sensitive configuration field/);
  await assert.rejects(c.saveDraft(author,'rollout',{message:'Bearer abcdefghijklmnopqrstuvwxyz'},0),/Secret-like/);
  assert.equal((await c.history(author,'rollout')).latest,0);
}));
test('IDP-08-042 concurrent publish and restore revision races have one winner',()=>fixture(async(c)=>{
  await publish(c,'feature',{enabled:true});const draft=await c.saveDraft(author,'feature',{enabled:false},1);await c.submit(author,'feature',draft.number);
  const approvals=await Promise.allSettled([c.approve(reviewer,'feature',2),c.approve({...reviewer,actorId:'other'},'feature',2),c.restore(author,'feature',1,2,1)]);
  assert.equal(approvals.filter(x=>x.status==='fulfilled').length,1);
  const restores=await Promise.allSettled([c.restore(author,'feature',1,2,2),c.restore(author,'feature',1,2,2)]);assert.equal(restores.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await c.read(scope,'feature','signed-in')).value.enabled,false);
}));
test('IDP-08-044 stable subject allocation across restart and many fixture subjects',()=>fixture(async(c,_store,file)=>{
  await publish(c,'rollout',policy(37));const reopened=sqlite(file);
  try {const second=service(reopened);const sample=[];for(let i=0;i<100;i++){const subject='fixture-'+i;const a=await c.previewRollout(author,'rollout',1,subject,'1.0.0',{});assert.deepEqual(a,await second.previewRollout(author,'rollout',1,subject,'1.0.0',{}));sample.push(a.enabled);}assert.ok(sample.some(Boolean)&&sample.some(x=>!x));}finally{reopened.close();}
}));
test('IDP-08-045 private rollout evaluation cannot cross tenant, project or environment',()=>fixture(async(c)=>{
  await publish(c,'rollout',policy(100));
  for(const actor of [foreign,{...author,projectId:'other'},{...author,environment:'staging'}])await assert.rejects(c.previewRollout(actor,'rollout',1,'subject','1.0.0',{}),/missing/);
  await assert.rejects(c.previewRollout({...author,permissions:[]},'rollout',1,'subject','1.0.0',{}),/denied/);
}));
test('reader reset fences old response and invalid intervals',async()=>{
  let resolve;const reader=createConfigReader('/api/config/flag',{enabled:false},{fetch:()=>new Promise(r=>{resolve=r;})});const pending=reader.read(0);reader.reset();resolve(Response.json({value:{enabled:true}}));assert.deepEqual(await pending,{enabled:false});assert.throws(()=>createConfigReader('/api/config/flag',{}, {refreshMs:-1}),/Invalid/);
});
