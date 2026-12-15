import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {MongoClient} from 'mongodb';
import {createRepositories} from '../../server/db/mongo.ts';
import {createApp} from '../../server/app/create-app.ts';
import {once} from 'node:events';
async function fixture(t){
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db),password='example-only-password';
 for(const tenant of ['a','b'])await r.identity.bootstrap(tenant,'owner@example.invalid',password);
 const a=await r.identity.login('a','owner@example.invalid',password),b=await r.identity.login('b','owner@example.invalid',password);
 return {r,db,a,b,actor:a.principal,tx:f=>r.transaction(f)};
}
test('original event consumer: concurrent drain, receipt deduplication, recipient and tenant replay fence',async t=>{
 const {r,db,actor,b,tx}=await fixture(t),out=r.business.events;
 const row=await tx(()=>r.business.create(actor,'contacts',{name:'Contact',data:{email:'contact@example.invalid'}}));
 const event=await out.rows.findOne({tenantId:'a',resourceId:row.id});assert.ok(event);
 const other=(await createRepositories(db)).business.events;
 const results=await Promise.all([out.processOne(r),other.processOne(r)]);assert.equal(results.filter(Boolean).length,1);
 assert.equal((await out.rows.findOne({tenantId:'a',id:event.id})).state,'delivered');assert.equal(await out.receipts.countDocuments({tenantId:'a',eventId:event.id}),1);
 await out.rows.updateOne({tenantId:'a',id:event.id},{$set:{state:'pending'}});assert.equal(await out.processOne(r),true);assert.equal((await out.inbox(actor,r)).length,1);
 assert.equal((await out.inbox(b.principal,r)).length,0);
 const updated=await tx(()=>r.business.change(actor,'contacts',row.id,1,{name:'Updated',data:row.data}));
 const dead=await out.rows.findOne({tenantId:'a',resourceId:row.id,revision:updated.revision});await out.rows.updateOne({tenantId:'a',id:dead.id},{$set:{state:'dead',attempts:8}});
 await assert.rejects(tx(()=>out.replay(b.principal,dead.id)),{code:'event_not_found'});await assert.rejects(tx(()=>out.replay({...actor,role:'viewer'},dead.id)),{code:'forbidden'});
 assert.equal((await tx(()=>out.replay(actor,dead.id))).replayed,true);assert.equal(await out.processOne(r),true);assert.equal((await out.inbox(actor,r)).length,2);
 await assert.rejects(tx(()=>out.markRead(b.principal,r,event.id)),{code:'notification_not_found'});await tx(()=>out.markRead(actor,r,event.id));assert.ok((await out.inbox(actor,r)).find(x=>x.id===event.id).readAt);
 await assert.rejects(tx(async()=>{await r.business.create(actor,'contacts',{name:'Rollback',data:{email:'rollback@example.invalid'}});throw Error('injected rollback');}),/injected rollback/);assert.equal(await out.rows.countDocuments({tenantId:'a'}),2);
});
test('original SLA worker: concurrent escalation once; paused, resolved and disabled entitlement excluded',async t=>{
 const {r,db,actor,b,tx}=await fixture(t);
 async function ticket(owner,name){const customer=await tx(()=>r.business.create(owner,'customers',{name:'Customer '+name,data:{email:'customer@example.invalid'}}));return tx(()=>r.business.create(owner,'tickets',{name,data:{customerId:customer.id,priority:'normal',description:'Issue'}}));}
 const active=await ticket(actor,'Active'),paused=await ticket(actor,'Paused'),resolved=await ticket(actor,'Resolved'),blocked=await ticket(b.principal,'Blocked');
 await tx(()=>r.support.pause(actor,r,paused.id,'pause'));await tx(()=>r.business.change(actor,'tickets',resolved.id,resolved.revision,undefined,'resolved'));
 await tx(()=>r.business.entitlements.register(b.principal,{key:'basic',version:1,capabilities:['CRM']}));
 const now=Date.now(),key='fixture-signing-key-'.repeat(4),body=JSON.stringify({eventId:'disabled-support',tenantId:'b',revision:1,planKey:'basic',planVersion:1,state:'active'}),signature=createHmac('sha256',key).update(now+'.'+body).digest('hex');
 await tx(()=>r.business.entitlements.sync(b.principal,{body,timestamp:now,signature},key,now));
 const before=new Date(now-3600000);await r.support.metadata.updateMany({ticketId:{$in:[active.id,paused.id,resolved.id,blocked.id]}},{$set:{responseDueAt:before,resolutionDueAt:before}});
 const second=(await createRepositories(db)).support;const counts=await Promise.all([r.support.escalateOverdue(r,new Date(now)),second.escalateOverdue(r,new Date(now))]);assert.equal(counts.reduce((a,b)=>a+b,0),1);assert.equal(await r.support.escalateOverdue(r,new Date(now)),0);
 for(const row of [active,paused,resolved,blocked])assert.equal((await r.business.rows.findOne({id:row.id,resource:'tickets'})).data.priority,row.id===active.id?'urgent':'normal');
 assert.equal((await r.identity.audit('a')).filter(x=>x.action==='siza.support.sla_auto_escalated').length,1);
 const event=await r.business.events.rows.findOne({tenantId:'a',resourceId:active.id,eventType:'support.sla_auto_escalated'});assert.equal(event.recipientId,actor.userId);assert.equal(await r.business.events.rows.countDocuments({tenantId:'a',eventType:'support.sla_auto_escalated'}),1);
 // Escalation transactions use real wall time for the outbox availability. A slow
 // CI runner can commit later than the synthetic SLA clock plus one second.
 const drainAt=new Date(Math.max(Date.now(),event.availableAt.getTime()));
 await r.business.events.tick(r,drainAt);assert.equal((await r.business.events.rows.findOne({tenantId:'a',id:event.id})).state,'delivered');assert.equal(await r.business.events.receipts.countDocuments({tenantId:'a',eventId:event.id}),1);assert.ok((await r.business.events.inbox(actor,r)).some(x=>x.id===event.id));
});
test('original discovery integration: real HTTP authorization, concurrent replay and one audit/event/receipt',async t=>{
 const {r,a,b,actor,tx}=await fixture(t);
 const op=await tx(()=>r.business.create(actor,'opportunities',{name:'Discovery',data:{amountMinor:1000,currency:'INR',probability:20}}));await tx(()=>r.business.change(actor,'opportunities',op.id,1,undefined,'discovery'));
 await tx(()=>r.identity.addMember(actor,'editor@example.invalid','example-only-password','editor'));
 const editor=await r.identity.login('a','editor@example.invalid','example-only-password');
 const app=createApp(r);const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
 const path='http://127.0.0.1:'+server.address().port+'/api/siza/integrations/crm-discovery',input={opportunityId:op.id,requirements:'Requirements',stakeholders:'Owner',qualification:'Qualified'};
 const call=(token,body=input)=>fetch(path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await call(editor.token)).status,403);assert.equal((await call(b.token)).status,404);
 const responses=await Promise.all([call(a.token),call(a.token)]);assert.deepEqual(responses.map(x=>x.status),[200,200]);const results=await Promise.all(responses.map(x=>x.json()));assert.equal(results[0].discoveryId,results[1].discoveryId);assert.equal(results.filter(x=>x.replayed).length,1);
 assert.equal((await call(a.token,{...input,requirements:'Different'})).status,409);
 const id=results[0].discoveryId;assert.equal(await r.business.rows.countDocuments({tenantId:'a',resource:'discovery_records',id}),1);assert.equal(await r.integrations.receipts.countDocuments({tenantId:'a',kind:'crm-discovery'}),1);assert.equal(await r.business.events.rows.countDocuments({tenantId:'a',resource:'discovery_records',resourceId:id}),1);assert.equal((await r.identity.audit('a')).filter(x=>x.action==='siza.integration.crm-discovery').length,1);
});
test('original plan lifecycle: signature, concurrency, monotonic revisions, scope and every subscription state',async t=>{
 const {r,actor,b,tx}=await fixture(t),ent=r.business.entitlements,key='fixture-signing-key-'.repeat(4),now=Date.now();
 for(const a of [actor,b.principal])await tx(()=>ent.register(a,{key:'pro',version:1,capabilities:['CRM','CareOS']}));
 const event={eventId:'trial-one',tenantId:'a',revision:1,planKey:'pro',planVersion:1,state:'trial'};
 const envelope=e=>{const body=JSON.stringify(e);return {body,timestamp:now,signature:createHmac('sha256',key).update(now+'.'+body).digest('hex')};};
 const call=(a,e)=>tx(async()=>{await r.business.fence(a.tenantId);const result=await ent.sync(a,envelope(e),key,now);if(!result.replayed)await r.identity.record(a,'siza.entitlement.sync',String(result.revision));return result;});
 await assert.rejects(tx(()=>ent.sync(actor,{...envelope(event),signature:'invalid'},key,now)),{code:'invalid_entitlement_signature'});
 const first=await Promise.all([call(actor,event),call(actor,event)]);assert.equal(first.filter(x=>x.replayed).length,1);
 for(const [i,state] of ['active','grace','suspended','canceled'].entries()){const res=await call(actor,{...event,eventId:'state-'+state,revision:i+2,state});assert.deepEqual(res.capabilities,['active','grace'].includes(state)?['CRM','CareOS'].sort():[]);}
 assert.equal((await call(actor,event)).replayed,true);await assert.rejects(call(actor,{...event,revision:6}),{code:'entitlement_event_conflict'});await assert.rejects(call(b.principal,{...event,tenantId:'b',revision:6}),{code:'entitlement_event_conflict'});await assert.rejects(call(actor,{...event,eventId:'old',revision:1}),{code:'stale_entitlement_revision'});
 assert.equal(await ent.receipts.countDocuments({tenantId:'a'}),5);assert.equal((await r.identity.audit('a')).filter(x=>x.action==='siza.entitlement.sync').length,5);assert.equal((await ent.status(b.principal)).current,null);
});
test('employee directory redacts private fields and all-record grants do not expand writes',async t=>{
 const {r,actor,tx}=await fixture(t);
 const employee=await tx(()=>r.business.create(actor,'employees',{name:'Employee',data:{email:'private@example.invalid',department:'IT',jobTitle:'Engineer'}}));await tx(()=>r.business.change(actor,'employees',employee.id,1,undefined,'active'));
 const member={...actor,userId:'reader',role:'editor',businessGrants:{PeopleOS:'read',CRM:'write','CRM-all':'read'}};
 const directory=await r.business.employeeDirectory(member);assert.equal(directory[0].department,'IT');assert.ok(!JSON.stringify(directory).includes('private@example.invalid'));await assert.rejects(r.business.list(member,'employees'),{code:'forbidden'});
 const contact=await tx(()=>r.business.create(actor,'contacts',{name:'Shared',data:{email:'contact@example.invalid'}}));assert.equal((await r.business.get(member,'contacts',contact.id)).id,contact.id);await assert.rejects(tx(()=>r.business.change(member,'contacts',contact.id,1,{name:'Unauthorized',data:contact.data})),{code:'record_not_found'});
});

test('unified workspace identity enforces explicit grants, role ceiling, tenant entitlement and revocation on original domains',async t=>{
 const {r,a,b,actor,tx}=await fixture(t);
 await tx(()=>r.identity.addMember(actor,'editor@example.invalid','example-only-password','editor'));await tx(()=>r.identity.addMember(actor,'viewer@example.invalid','example-only-password','viewer'));
 const editor=await r.identity.login('a','editor@example.invalid','example-only-password'),viewer=await r.identity.login('a','viewer@example.invalid','example-only-password');
 const app=createApp(r),server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));const origin='http://127.0.0.1:'+server.address().port+'/api';
 const call=(path,token,body)=>fetch(origin+path,{headers:{...(token?{authorization:'Bearer '+token}:{}),'content-type':'application/json'},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
 assert.equal((await call('/siza/features/cms',editor.token)).status,403);assert.equal((await call('/siza/features/lms',null)).status,401);
 await tx(()=>r.identity.setBusinessGrants(actor,editor.principal.userId,{CMS:'write',Forma:'read',LMS:'read'}));
 await tx(()=>r.identity.setBusinessGrants(actor,viewer.principal.userId,{CMS:'write'}));
 const e=await r.identity.login('a','editor@example.invalid','example-only-password'),v=await r.identity.login('a','viewer@example.invalid','example-only-password');
 assert.equal((await call('/siza/features/cms',editor.token)).status,401);
 assert.equal((await call('/siza/features/forma',e.token)).status,200);
 assert.equal((await call('/siza/features/forma',e.token,{name:'Form',data:{questions:['Question']}})).status,403);
 assert.equal((await call('/siza/features/lms/course/history',e.token)).status,403);
 assert.equal((await call('/siza/learning/course/report',e.token)).status,403);
 assert.equal((await call('/siza/features/cms',v.token,{name:'Article',data:{body:'Text'}})).status,403);
 const article=await (await call('/siza/features/cms',e.token,{name:'Article',data:{body:'Text',public:true}})).json();assert.ok(article.id);
 assert.equal((await call('/siza/features/cms/'+article.id+'/transition',e.token,{revision:1,state:'published'})).status,200);
 assert.equal((await call('/public/siza/a/cms/'+article.id,null)).status,200);
 assert.equal((await (await call('/siza/features/cms',b.token)).json()).items.length,0);
 await tx(()=>r.business.entitlements.register(actor,{key:'limited',version:1,capabilities:['Forma']}));
 const timestamp=Date.now(),body=JSON.stringify({eventId:'workspace-plan',tenantId:'a',revision:1,planKey:'limited',planVersion:1,state:'active'}),key='fixture-signing-key-'.repeat(4),signature=createHmac('sha256',key).update(timestamp+'.'+body).digest('hex');
 await tx(()=>r.business.entitlements.sync(actor,{body,timestamp,signature},key,timestamp));
 assert.equal((await call('/siza/features/cms',a.token)).status,403);assert.equal((await call('/siza/features/cms',e.token)).status,403);
 assert.equal((await call('/public/siza/a/cms/'+article.id,null)).status,404);
 assert.equal((await call('/siza/features/forma',e.token)).status,200);
});
test('native CMS nested relations and template graph preserve the original destructive-action contract',async t=>{
 const {r,actor,b,tx}=await fixture(t),repo=r.siza;
 const target=await tx(()=>repo.create(actor,'cms',{name:'Target',data:{body:'Target',model:'article',public:true}}));const published=await tx(()=>repo.transition(actor,'cms',target.id,1,'published'));
 const sourceFields={text:{type:'text'},nested:{type:'component',fields:{ref:{type:'relation',targetModel:'article'}}}};
 const source=await tx(()=>repo.create(actor,'cms',{name:'Text only',data:{body:'Source',model:'source',fields:sourceFields,values:{text:target.id}}}));
 assert.equal(await repo.incoming('a',target.id,false),false);
 await assert.rejects(tx(()=>repo.create(b.principal,'cms',{name:'Foreign',data:{body:'Source',model:'source',fields:sourceFields,values:{nested:{ref:target.id}}}})),{code:'content_relation_unavailable'});
 const linked=await tx(()=>repo.update(actor,'cms',source.id,1,{name:'Linked',data:{body:'Source',model:'source',fields:sourceFields,values:{nested:{ref:target.id}}}}));
 assert.equal(await repo.incoming('a',target.id,false),true);assert.equal(await repo.incoming('a',target.id,true),false);
 const live=await tx(()=>repo.transition(actor,'cms',linked.id,linked.revision,'published'));assert.equal(await repo.incoming('a',target.id,true),true);
 await assert.rejects(tx(()=>repo.transition(actor,'cms',target.id,published.revision,'archived')),{code:'content_relation_in_use'});
 const template=await tx(()=>repo.saveTemplate(actor,'cms','nested-template',live.id,live.revision));await tx(()=>repo.transition(actor,'cms',live.id,live.revision,'archived'));
 assert.equal(await repo.incoming('a',target.id,true),false);assert.equal(await repo.incoming('a',target.id,false),true);
 await tx(()=>repo.removeTemplate(actor,'cms',template.id));assert.equal(await repo.incoming('a',target.id,false),false);
 assert.equal((await tx(()=>repo.transition(actor,'cms',target.id,published.revision,'archived'))).state,'archived');
});
test('native fixed-domain integration references are tenant fenced and never interpreted as external URLs',async t=>{
 const {r,actor,b,tx}=await fixture(t);
 const doc=await tx(()=>r.siza.create(actor,'cms',{name:'Document',data:{body:'Knowledge text'}}));await tx(()=>r.siza.transition(actor,'cms',doc.id,1,'published'));
 await assert.rejects(tx(()=>r.integrations.run(b.principal,r,'cms-knowledge',{documentId:doc.id,revision:2})),{code:'publication_revision_conflict'});
 await assert.rejects(tx(()=>r.integrations.run(actor,r,'cms-knowledge',{documentId:'https://example.invalid',revision:2})),{code:'publication_revision_conflict'});
 assert.ok((await tx(()=>r.integrations.run(actor,r,'cms-knowledge',{documentId:doc.id,revision:2}))).articleId);
 const form=await tx(()=>r.siza.create(actor,'forma',{name:'Closed form',data:{questions:['Answer'],closesAt:'2020-01-01T00:00:00Z',public:true}}));await tx(()=>r.siza.transition(actor,'forma',form.id,1,'published'));
 await assert.rejects(tx(()=>r.siza.submit(actor,form.id,['Value'])),{code:'form_unavailable'});
});

test('original ticket reopen and CMS references use native lifecycle and tenant access',async t=>{
 const {r,actor,b,tx}=await fixture(t);
 const customer=await tx(()=>r.business.create(actor,'customers',{name:'Customer',data:{email:'customer@example.invalid'}}));
 const ticket=await tx(()=>r.business.create(actor,'tickets',{name:'Issue',data:{customerId:customer.id,priority:'normal',description:'Details'}}));
 const resolved=await tx(()=>r.business.change(actor,'tickets',ticket.id,1,undefined,'resolved'));
 const closed=await tx(()=>r.business.change(actor,'tickets',ticket.id,resolved.revision,undefined,'closed'));
 const open=await tx(()=>r.business.change(actor,'tickets',ticket.id,closed.revision,undefined,'open'));assert.equal(open.state,'open');
 const meta=await r.support.metadata.findOne({tenantId:'a',ticketId:ticket.id});assert.equal(meta.resolvedAt,null);assert.ok(meta.resolutionDueAt.getTime()>Date.now());
 const doc=await tx(()=>r.siza.create(actor,'cms',{name:'Creative',data:{body:'Copy'}}));
 const data={contentId:doc.id,headline:'Headline'};
 assert.ok((await tx(()=>r.business.create(actor,'creatives',{name:'Creative',data}))).id);
 await assert.rejects(tx(()=>r.business.create(b.principal,'creatives',{name:'Foreign',data})),{code:'invalid_reference'});
 await assert.rejects(tx(()=>r.business.create({...actor,role:'editor',businessGrants:{Marketing:'write'}},'creatives',{name:'Denied',data})),{code:'reference_forbidden'});
});
