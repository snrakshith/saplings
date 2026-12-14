import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHmac} from 'node:crypto';
import {MongoClient} from 'mongodb';
import {createRepositories} from '../../server/db/mongo.ts';
import {createApp} from '../../server/app/create-app.ts';
import {once} from 'node:events';
async function fixture(t){
 const client=new MongoClient(process.env.SAP_TEST_MONGO_URI);await client.connect();
 const db=client.db('sap_test_'+randomUUID().replaceAll('-',''));
 t.after(async()=>{try{await db.dropDatabase();}finally{await client.close();}});
 const r=await createRepositories(db);for(const tenant of ['a','b'])await r.identity.bootstrap(tenant,'owner@example.invalid','example-only-password');
 const a=await r.identity.login('a','owner@example.invalid','example-only-password'),b=await r.identity.login('b','owner@example.invalid','example-only-password');
 const server=createApp(r).listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
 const request=async(path,body,session=a)=>{const res=await fetch('http://127.0.0.1:'+server.address().port+'/api'+path,{headers:{authorization:'Bearer '+session.token,'content-type':'application/json'},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});return {status:res.status,body:await res.json()};};
 return {r,a,b,request,tx:f=>r.transaction(f)};
}
test('Forma historical response review preserves labels across form edits, rejects foreign tenant and response',async t=>{
 const {r,a,b,request,tx}=await fixture(t),actor=a.principal;
 let form=await tx(()=>r.siza.create(actor,'forma',{name:'Survey',data:{questions:[{id:'q1',label:'Original question',kind:'text',required:true}]}}));
 form=await tx(()=>r.siza.transition(actor,'forma',form.id,form.revision,'published'));
 const old=await tx(()=>r.siza.submit(actor,form.id,['First'],false,form.revision)),oldRevision=form.revision;
 form=await tx(()=>r.siza.transition(actor,'forma',form.id,form.revision,'closed'));
 form=await tx(()=>r.siza.transition(actor,'forma',form.id,form.revision,'draft'));
 form=await tx(()=>r.siza.update(actor,'forma',form.id,form.revision,{name:'Survey',data:{questions:[{id:'q1',label:'New question',kind:'text',required:true}]}}));
 form=await tx(()=>r.siza.transition(actor,'forma',form.id,form.revision,'published'));
 await tx(()=>r.siza.submit(actor,form.id,['Second'],false,form.revision));
 const path='/siza/features/forma/'+form.id+'/response-review';
 const review=await request(path+'?revision='+oldRevision);assert.equal(review.status,200);assert.equal(review.body.items.length,1);assert.equal(review.body.items[0].questions[0].label,'Original question');assert.equal(review.body.items[0].questions[0].value,'First');
 assert.equal((await request(path+'?responseId='+old.id)).body.items[0].snapshotAvailable,true);
 assert.equal((await request(path+'?responseId='+randomUUID())).status,404);
 assert.equal((await request(path,undefined,b)).status,404);
});
test('DCS mapping is revision-bound, scoped and auditable; account evaluation uses saved mapping',async t=>{
 const {r,a,b,request,tx}=await fixture(t),actor=a.principal;
 let flag=await tx(()=>r.siza.create(actor,'flags',{name:'Feature',data:{description:'Feature',projectId:'demo',environment:'development',rolloutPercent:0,requireRegisteredAccount:true}}));
 const account={projectId:'demo',environment:'development',account:'customer',expectedRevision:0,active:true,expiresAt:null,attributes:{},poc:{name:'',escalationMail:'',oncallId:''}};
 await tx(()=>r.siza.workspace.saveAccount(actor,account));
 const path='/siza/features/flags/'+flag.id+'/account-mapping',payload={revision:flag.revision,enabledAccounts:['customer'],disabledAccounts:[]};
 assert.equal((await request(path,{...payload,enabledAccounts:['unknown']})).status,400);
 assert.equal((await request(path,{...payload,disabledAccounts:['customer']})).status,400);
 const result=await request(path,payload);assert.equal(result.status,200);assert.equal(await r.siza.evaluateScoped('a',result.body,'customer',{}),true);
 assert.equal((await request(path,payload)).status,409);assert.equal((await request(path,payload,b)).status,404);
});
test('LMS journey projects only own enrollment, hides correct answers and exposes issued certificate',async t=>{
 const {r,a,b,request,tx}=await fixture(t),actor=a.principal;
 let course=await tx(()=>r.siza.create(actor,'lms',{name:'Course',data:{lessons:['Introduction']}}));
 await tx(()=>r.learning.setAssessment(actor,course.id,{questions:[{prompt:'Question',choices:['Yes','No'],correct:0}],passPercent:100}));
 course=await tx(()=>r.siza.transition(actor,'lms',course.id,course.revision,'published'));
 const path='/siza/learning/'+course.id;
 assert.equal((await request(path+'/journey')).body.enrolled,false);
 await tx(()=>r.learning.enroll(actor,course.id));
 let state=(await request(path+'/journey')).body;assert.equal(state.approved,true);assert.equal(Object.hasOwn(state.assessment.questions[0],'correct'),false);
 await tx(()=>r.siza.learn(actor,course.id,0,course.revision,'0'));await tx(()=>r.learning.attempt(actor,course.id,[0]));const certificate=await tx(()=>r.learning.certificate(actor,course.id));
 state=(await request(path+'/journey')).body;assert.equal(state.sections[0].completed,true);assert.equal(state.attempts[0].passed,true);assert.equal(state.certificate.id,certificate.id);
 assert.equal((await request(path+'/journey',undefined,b)).status,404);
});

test('DCS name lookup enforces project environment tenant and expiry',async t=>{
 const {r,a,b,request,tx}=await fixture(t),actor=a.principal;
 const data={description:'Feature',projectId:'demo',environment:'development',enabledAccounts:['customer'],expiresAt:Date.now()+60000,poc:{name:'Ops',escalationMail:'ops@example.invalid',oncallId:'team'}};
 const flag=await tx(()=>r.siza.create(actor,'flags',{name:'Feature',data}));
 const path='/siza/features/flags/by-name/evaluate',payload={name:'Feature',projectId:'demo',environment:'development',account:'customer'};
 assert.equal((await request(path,payload)).body.enabled,true);
 assert.equal((await request(path,{...payload,projectId:'other'})).status,404);
 assert.equal((await request(path,{...payload,environment:'production'})).status,404);
 assert.equal((await request(path,payload,b)).status,404);
 const expired=await tx(()=>r.siza.update(actor,'flags',flag.id,flag.revision,{name:'Feature',data:{...data,expiresAt:Date.now()-1000}}));
 assert.equal((await request(path,payload)).body.enabled,false);
 assert.equal((await request('/siza/features/flags/'+expired.id+'/evaluate',{account:'customer'})).body.enabled,false);
 await assert.rejects(tx(()=>r.siza.create(actor,'flags',{name:'Feature',data})),{code:'flag_name_conflict'});
 assert.equal((await request(path,payload)).body.enabled,false);
 const other=await tx(()=>r.siza.create(actor,'flags',{name:'Feature',data:{...data,projectId:'other'}}));assert.ok(other.id);
});

test('editorial template revision is immutable and instantiated privately',async t=>{
 const {r,a,b,request,tx}=await fixture(t),actor=a.principal;
 const row=await tx(()=>r.siza.create(actor,'cms',{name:'Source',data:{body:'Original',public:true}}));
 const base='/siza/features/cms/templates',saved=await request(base,{name:'Template',sourceId:row.id,revision:row.revision});assert.equal(saved.status,201);
 assert.equal((await request(base,{name:'Template',sourceId:row.id,revision:row.revision})).status,409);
 await tx(()=>r.siza.update(actor,'cms',row.id,row.revision,{name:'Source',data:{body:'Edited',public:true}}));
 const made=await request(base+'/'+saved.body.id+'/instantiate',{name:'Copy'});assert.equal(made.status,201);assert.equal(made.body.state,'draft');assert.equal(made.body.data.body,'Original');assert.equal(made.body.data.public,false);
 assert.equal((await request(base+'/'+saved.body.id+'/instantiate',{name:'Foreign'},b)).status,404);
 assert.equal((await request(base+'/'+saved.body.id+'/remove',{})).status,200);assert.equal((await request(base)).body.items.length,0);
});
test('Forma archive preserves historical responses while preventing further submissions',async t=>{
 const {r,a,request,tx}=await fixture(t);let form=await tx(()=>r.siza.create(a.principal,'forma',{name:'Archive',data:{questions:['Question']}}));
 form=await tx(()=>r.siza.transition(a.principal,'forma',form.id,form.revision,'published'));await tx(()=>r.siza.submit(a.principal,form.id,['Answer'],false,form.revision));
 form=await tx(()=>r.siza.transition(a.principal,'forma',form.id,form.revision,'archived'));
 assert.equal((await request('/siza/features/forma/'+form.id+'/submit',{answers:['New'],revision:form.revision})).status,404);
 assert.equal((await request('/siza/features/forma/'+form.id+'/response-review')).body.items[0].questions[0].value,'Answer');
 const exported=await request('/siza/features/forma/'+form.id+'/export-keyed');assert.equal(exported.status,200);assert.match(exported.body.csv,/question_id/);assert.match(exported.body.csv,/Answer/);
});
test('Original DCS membership-only evaluation does not expose flag to unmapped accounts',async t=>{
 const {r,a,request,tx}=await fixture(t);const flag=await tx(()=>r.siza.create(a.principal,'flags',{name:'Association',data:{description:'Flag',associationOnly:true,enabledAccounts:['customer']}}));
 const active=await tx(()=>r.siza.transition(a.principal,'flags',flag.id,flag.revision,'enabled')),path='/siza/features/flags/'+active.id+'/evaluate';
 assert.equal((await request(path,{account:'customer'})).body.enabled,true);assert.equal((await request(path,{account:'unknown'})).body.enabled,false);
});

test('LMS navigation is enrolled and revision-bound; expired certificates fail verification',async t=>{
 const {r,a,b,request,tx}=await fixture(t);let course=await tx(()=>r.siza.create(a.principal,'lms',{name:'Navigation',data:{lessons:['One','Two'],certificateValidityDays:2,enrollmentApproval:true}}));
 course=await tx(()=>r.siza.transition(a.principal,'lms',course.id,course.revision,'published'));
 const base='/siza/learning/'+course.id,nav={revision:course.revision,sectionId:'0',action:'bookmark'};
 assert.equal((await request(base+'/navigation',nav)).status,403);
 await tx(()=>r.learning.approve(a.principal,course.id,a.principal.userId));
 assert.deepEqual((await request(base+'/navigation',nav)).body.bookmarks,['0']);
 assert.equal((await request(base+'/navigation',{...nav,action:'resume'})).body.resume,'0');
 assert.equal((await request(base+'/navigation',{...nav,revision:0})).status,400);
 assert.equal((await request(base+'/navigation',nav,b)).status,404);
 await tx(()=>r.siza.learn(a.principal,course.id,0,course.revision,'0'));await tx(()=>r.siza.learn(a.principal,course.id,1,course.revision,'1'));
 const cert=await tx(()=>r.learning.certificate(a.principal,course.id));
 assert.equal((await request(base+'/certificate/'+cert.id)).body.valid,true);
 await r.learning.certificates.updateOne({tenantId:'a',id:cert.id},{$set:{expiresAt:new Date(Date.now()-1000).toISOString()}});
 assert.equal((await request(base+'/certificate/'+cert.id)).body.valid,false);
 assert.equal((await request(base+'/certificate/'+cert.id,undefined,b)).status,404);
});
test('Vaulta inline migration preserves object integrity and tenant boundaries',async t=>{
 const {r,a,b,request}=await fixture(t),actor=a.principal,id=randomUUID(),base64=Buffer.from('legacy').toString('base64');
 await r.vaulta.items.insertOne({tenantId:'a',id,ownerId:actor.userId,kind:'file',name:'legacy.bin',parentId:null,size:6,base64,trashed:false,starredBy:[],sharedWith:[],revision:1,updatedAt:new Date().toISOString()});
 assert.equal((await request('/siza/vaulta/objects/migrate-inline',{limit:5},b)).body.migrated,0);
 const result=await request('/siza/vaulta/objects/migrate-inline',{limit:5});assert.equal(result.body.migrated,1);assert.equal(result.body.remaining,0);
 assert.equal((await r.vaulta.download(actor,id)).base64,base64);assert.equal((await r.vaulta.items.findOne({id})).revision,1);
 assert.equal((await request('/siza/vaulta/objects/migrate-inline',{limit:5})).body.migrated,0);
});
test('customer knowledge exposes published articles only and records customer feedback',async t=>{
 const {r,a,b,request,tx}=await fixture(t),actor=a.principal;
 const customer=await tx(()=>r.business.create(actor,'customers',{name:'Customer',data:{email:'customer@example.invalid'}}));
 await tx(()=>r.identity.addMember(actor,'viewer@example.invalid','example-only-password','viewer'));const viewer=await r.identity.login('a','viewer@example.invalid','example-only-password');
 await tx(()=>r.support.portal.bind(actor,r,viewer.principal.userId,customer.id,0));
 const now=new Date().toISOString(),id=randomUUID(),hidden=randomUUID();
 for(const [article,state] of [[id,'published'],[hidden,'draft']])await r.business.rows.insertOne({tenantId:'a',resource:'knowledge_articles',id:article,name:'Article '+state,data:{body:'Help'},ownerId:actor.userId,state,revision:1,updatedAt:now});
 const path='/siza/support/portal/knowledge';
 const found=await request(path,undefined,viewer);assert.equal(found.status,200);assert.deepEqual(found.body.items.map(x=>x.id),[id]);
 assert.equal((await request(path+'/'+hidden+'/feedback',{helpful:true},viewer)).status,404);
 assert.equal((await request(path+'/'+id+'/feedback',{helpful:true},viewer)).status,200);
 assert.equal((await request(path,undefined,viewer)).body.items[0].helpful,true);
 assert.equal((await request(path,undefined,b)).status,403);
});

test('configuration restore is independent of the bounded history listing and scoped to the active tenant/project/environment',async t=>{
 const {r,a,b,request}=await fixture(t),name='versioned',projectId='sample',environment='staging';
 for(let rev=0;rev<102;rev++)await r.configs.create('a',{name,projectId,environment,data:{value:rev}},rev);
 assert.equal((await r.configs.history('a',name,environment,projectId)).length,100);
 const path='/siza/config/'+name+'/restore?projectId='+projectId+'&environment='+environment;
 const payload={revision:1,expectedRevision:102};
 assert.equal((await request(path,payload,b)).status,404);
 const restored=await request(path,payload,a);assert.equal(restored.status,201);assert.equal(restored.body.revision,103);assert.deepEqual(restored.body.data,{value:0});
 assert.equal((await request(path,payload,a)).status,409);
});

test('CMS publication delivery is atomic, tenant-scoped, signed and retryable',async t=>{
 const {r,a,b,request,tx}=await fixture(t),base='/siza/features/cms/delivery';
 const hook=await request(base+'/hooks',{name:'test',events:['content.published'],failFirst:1});assert.equal(hook.status,201);assert.equal(hook.body.provider,'mock');
 const draft=await tx(()=>r.siza.create(a.principal,'cms',{name:'Delivery',data:{body:'Content'}}));
 await assert.rejects(tx(async()=>{await r.siza.transition(a.principal,'cms',draft.id,1,'published');throw Error('rollback');}),/rollback/);
 assert.equal((await request(base+'/history')).body.items.length,0);
 await tx(()=>r.siza.transition(a.principal,'cms',draft.id,1,'published'));
 assert.equal((await request(base+'/history',undefined,b)).body.items.length,0);
 const first=await request(base+'/tick',{});assert.equal(first.body.state,'pending');
 const second=await tx(()=>r.siza.delivery.tick(a.principal,new Date(Date.now()+60000)));assert.equal(second.state,'delivered');
 const receipt=await r.siza.delivery.receipts.findOne({tenantId:'a',id:second.id});assert.equal(receipt.payload.id,draft.id);assert.match(receipt.signature,/^[a-f0-9]{64}$/);
 assert.equal((await request(base+'/tick',{})).body.processed,false);
 assert.equal((await request(base+'/hooks')).body.items[0].secret,undefined);
});
test('Forma supports the original 200-question limit and 10000-character text answers',async t=>{
 const {r,a,request,tx}=await fixture(t);const questions=Array.from({length:200},(_,i)=>({id:'q'+i,label:'Question '+i,kind:'text',required:i===0}));
 const row=await tx(()=>r.siza.create(a.principal,'forma',{name:'Large',data:{questions}}));const pub=await tx(()=>r.siza.transition(a.principal,'forma',row.id,1,'published'));
 const result=await request('/siza/features/forma/'+row.id+'/submit',{revision:pub.revision,answers:questions.map((_,i)=>i===0?'x'.repeat(10000):'')});assert.equal(result.status,201);
 assert.equal((await request('/siza/features/forma/'+row.id+'/submit',{revision:pub.revision,answers:[...questions.map(()=>''),'extra']})).status,400);
});

test('LMS media snapshots enforce preview/enrollment and tenant isolation',async t=>{
 const {r,a,b,request,tx}=await fixture(t);const file=await tx(()=>r.vaulta.create(a.principal,'handout.pdf',null,Buffer.from('%PDF-1.4\nexample').toString('base64')));
 const draft=await tx(()=>r.siza.create(a.principal,'lms',{name:'Media',data:{lessons:['Intro'],enrollmentApproval:true}}));
 const base='/siza/learning/'+draft.id+'/media',input={revision:1,sectionId:'0',fileId:file.id};
 const privateFile=await request(base,input);assert.equal(privateFile.status,201);const preview=await request(base,{...input,preview:true});assert.equal(preview.status,201);
 assert.equal((await request(base,input,b)).status,404);await tx(()=>r.siza.transition(a.principal,'lms',draft.id,1,'published'));
 assert.equal((await request(base)).body.items.length,1);assert.equal((await request(base+'/'+privateFile.body.id)).status,404);
 await tx(()=>r.learning.approve(a.principal,draft.id,a.principal.userId));assert.equal((await request(base)).body.items.length,2);assert.equal((await request(base+'/'+privateFile.body.id)).body.base64,Buffer.from('%PDF-1.4\nexample').toString('base64'));
 assert.equal((await request(base+'/'+privateFile.body.id,undefined,b)).status,404);
});
test('Vaulta mock S3 replication stages commits, retries and verifies digest',async t=>{
 const {r,a,b,request,tx}=await fixture(t);const file=await tx(()=>r.vaulta.create(a.principal,'replica.bin',null,Buffer.from('object').toString('base64')));
 const base='/siza/vaulta/replica';assert.equal((await request(base)).body.pending,1);assert.equal((await request(base,undefined,b)).body.pending,0);
 const failed=await request(base+'/tick',{fail:true});assert.equal(failed.body.state,'pending');
 const next=await tx(()=>r.vaulta.replica.process(a.principal,r.vaulta.objects,false,new Date(Date.now()+60000)));assert.equal(next.state,'done');
 assert.equal((await request(base+'/'+file.id+'/verify')).body.replicated,true);
 assert.equal((await request(base+'/'+file.id+'/verify',undefined,b)).status,409);
 const trashed=await tx(()=>r.vaulta.mutate(a.principal,file.id,file.revision,'trash'));await tx(()=>r.vaulta.purge(a.principal,file.id,trashed.revision));
 assert.equal((await request(base+'/tick',{})).body.operation,'delete');assert.equal(await r.vaulta.replica.remote.countDocuments({tenantId:'a',id:file.id}),0);
});
test('Business invoice reconciliation prevents overpayment, mismatched currency and unpaid settlement',async t=>{
 const {r,a,b,request,tx}=await fixture(t);const actor=a.principal,create=(resource,data)=>tx(()=>r.business.create(actor,resource,{name:resource,data})),change=(row,state)=>tx(()=>r.business.change(actor,row.resource,row.id,row.revision,undefined,state));
 const customer=await create('customers',{email:'billing@example.invalid'}),invoice=await change(await create('invoices',{customerId:customer.id,amountMinor:100,currency:'INR',dueDate:'2030-01-01'}),'active');
 const path='/siza/business/finance/invoices/'+invoice.id;
 assert.equal((await request(path+'/settle',{revision:invoice.revision})).status,409);
 const payment=await change(await create('payments',{invoiceId:invoice.id,amountMinor:100,currency:'INR',reference:'local-1'}),'active');await change(payment,'completed');
 await assert.rejects(change(await create('payments',{invoiceId:invoice.id,amountMinor:1,currency:'INR',reference:'local-2'}),'active'),{code:'invoice_overpayment'});
 assert.equal((await request(path+'/balance')).body.balanceMinor,0);assert.equal((await request(path+'/balance',undefined,b)).status,404);assert.equal((await request(path+'/settle',{revision:invoice.revision})).body.state,'completed');
});

test('original consent and compliance modules have native authenticated lifecycle and immutable receipts',async t=>{
 const {r,a,b,request}=await fixture(t),root='/siza/business/specialty';
 const record=await request(root+'/compliance/controls',{name:'Access review',data:{description:'Review permissions'}});assert.equal(record.status,201);
 const id=record.body.id;assert.equal((await request(root+'/compliance/controls/'+id,undefined,b)).status,404);
 assert.equal((await request(root+'/compliance/control-checks',{controlId:id,controlRevision:2,passed:true})).status,409);
 assert.equal((await request(root+'/compliance/control-checks',{controlId:id,controlRevision:1,passed:true})).status,201);
 assert.equal((await request(root+'/compliance/control-checks/'+id)).body.items.length,1);
 const changed=await request(root+'/compliance/controls/'+id+'/change',{revision:1,input:{name:'Revised',status:'active',data:{}}});assert.equal(changed.body.revision,2);
 assert.equal((await request(root+'/compliance/controls/'+id+'/archive',{revision:1})).status,409);
 const input={subjectId:'subject',domainId:'site',policyVersion:'v1',categories:{marketing:true,analytics:false}};
 assert.equal((await request(root+'/consent/decisions',input)).status,201);assert.equal((await request(root+'/consent/decisions/subject/site/marketing')).body.allowed,true);
 assert.equal((await request(root+'/consent/decisions',{...input,categories:{marketing:false}})).status,201);
 assert.equal((await request(root+'/consent/decisions/subject/site/marketing')).body.allowed,false);
 assert.equal((await request(root+'/consent/decisions/subject/site/necessary')).body.allowed,true);
 assert.equal((await request(root+'/consent/decisions/subject/site')).body.items.length,2);assert.equal((await request(root+'/consent/decisions/subject/site',undefined,b)).body.items.length,0);
 assert.equal(await r.business.specialty.decisions.countDocuments({tenantId:'a'}),2);
});

test('CMS model components are revision-pinned and public locale fallback returns immutable values only',async t=>{
 const {r,a,b,request,tx}=await fixture(t),base='/siza/features/cms';
 const component=await request(base+'/components',{slug:'summary',name:'Summary',expectedRevision:0,fields:{text:{type:'text',required:true}}});assert.equal(component.status,201);
 assert.equal((await request(base+'/locales',{code:'en-US',name:'English'})).status,201);
 const model=await request(base+'/models',{slug:'articles',name:'Articles',kind:'collection',fields:{},componentRefs:{summary:{slug:'summary',revision:1,required:true}},expectedRevision:0});assert.equal(model.status,201);
 assert.equal((await request(base+'/models',{slug:'foreign',name:'Foreign',kind:'collection',fields:{},componentRefs:{summary:{slug:'summary',revision:1}},expectedRevision:0},b)).status,404);
 const row=await tx(()=>r.siza.create(a.principal,'cms',{name:'Article',data:{body:'Public',model:'articles',modelRevision:1,fields:model.body.fields,values:{summary:{text:'Original'}},locale:'en-US',translationKey:'article',public:true}}));
 await tx(()=>r.siza.transition(a.principal,'cms',row.id,1,'published'));
 const delivery=await r.siza.contentDelivery('a','articles','fr-FR','article','en-US');assert.deepEqual(delivery.items[0].data,{summary:{text:'Original'}});
 assert.equal((await r.siza.contentDelivery('a','articles','fr-FR','article')).items.length,0);
 await assert.rejects(r.siza.contentDelivery('b','articles'),{code:'model_not_found'});
});
test('paid LMS metadata requires approval and enrollment requests are tenant scoped',async t=>{
 const {r,a,b,request,tx}=await fixture(t);const course=await tx(()=>r.siza.create(a.principal,'lms',{name:'Paid',data:{lessons:['Intro'],price:100,discount:10,category:'Engineering'}}));assert.equal(course.data.enrollmentApproval,true);
 await tx(()=>r.siza.transition(a.principal,'lms',course.id,1,'published'));const base='/siza/learning/'+course.id;
 assert.equal((await request(base+'/enroll',{})).body.approved,false);assert.equal((await request(base+'/enrollment-requests')).body.items.length,1);assert.equal((await request(base+'/enrollment-requests',undefined,b)).status,404);
});

test('Forma permits empty drafts and full titles but fences empty publication; knowledge articles have a real publication lifecycle',async t=>{
 const {r,a,b,request,tx}=await fixture(t);
 const draft=await request('/siza/features/forma',{name:'Customer satisfaction survey',data:{questions:[],public:false}});assert.equal(draft.status,201);
 const id=draft.body.id;assert.equal((await request('/siza/features/forma/'+id)).status,200);assert.equal((await request('/siza/features/forma/'+id,undefined,b)).status,404);
 await assert.rejects(tx(()=>r.siza.transition(a.principal,'forma',id,1,'published')),{code:'form_has_no_questions'});
 const article=await tx(()=>r.business.create(a.principal,'knowledge_articles',{name:'Help article',data:{body:'Help'}}));
 const published=await tx(()=>r.business.change(a.principal,'knowledge_articles',article.id,article.revision,undefined,'published'));assert.equal(published.state,'published');
 await assert.rejects(tx(()=>r.business.change(a.principal,'knowledge_articles',published.id,published.revision,{name:'Changed',data:{body:'Changed'}})),{code:'record_not_editable'});
});

test('CMS bulk editorial grouping is tenant fenced and preserves publication revisions',async t=>{
 const {r,a,b,request,tx}=await fixture(t);const article=await tx(()=>r.siza.create(a.principal,'cms',{name:'Article',data:{body:'Public',public:true}}));const published=await tx(()=>r.siza.transition(a.principal,'cms',article.id,article.revision,'published'));
 const path='/siza/features/cms/editorial-organization',input={ids:[article.id],folder:'Guides',tags:['onboarding']};assert.equal((await request(path,input,b)).status,404);assert.equal((await request(path,input)).status,200);assert.equal((await r.siza.get('a','cms',article.id)).revision,published.revision);const report=await request('/siza/features/cms/editorial-report');assert.equal(report.body.organization[0].folder,'Guides');assert.equal((await request('/siza/features/cms/editorial-report',undefined,b)).body.organization.length,0);
});

test('LMS republication migrates stable section progress and fences prior assessment passes',async t=>{const {r,a,tx}=await fixture(t),actor=a.principal,chapter=(sections)=>({chapters:[{id:'chapter',title:'Chapter',sections:sections.map(([id,title])=>({id,title,status:'published'}))}]});let course=await tx(()=>r.siza.create(actor,'lms',{name:'Revised course',data:chapter([['first','First'],['second','Second']])}));course=await tx(()=>r.siza.transition(actor,'lms',course.id,course.revision,'published'));await tx(()=>r.learning.enroll(actor,course.id));await tx(()=>r.siza.learn(actor,course.id,0,course.revision,'first'));course=await tx(()=>r.siza.transition(actor,'lms',course.id,course.revision,'draft'));course=await tx(()=>r.siza.update(actor,'lms',course.id,course.revision,{name:course.name,data:chapter([['second','Second'],['first','First'],['third','Third']])}));course=await tx(()=>r.siza.transition(actor,'lms',course.id,course.revision,'published'));const journey=await r.learning.journey(actor,course.id);assert.deepEqual(journey.sections.map(x=>x.completed),[false,true,false]);assert.equal(course.data.assessmentEpoch,course.revision);});

test('signed Siza plan events are monotonic, tenant bound and deny even administrator access after cancellation',async t=>{const {r,a,b,request,tx}=await fixture(t),actor=a.principal,key=randomBytes(32).toString('hex'),p=r.business.entitlements;await tx(()=>p.register(actor,{key:'standard',version:1,capabilities:['CRM']}));const sign=event=>{const body=JSON.stringify(event),timestamp=Date.now();return {body,timestamp,signature:createHmac('sha256',key).update(timestamp+'.'+body).digest('hex')};},event={eventId:'event-one',tenantId:'a',revision:1,planKey:'standard',planVersion:1,state:'active'};await assert.rejects(tx(()=>p.sync(actor,{...sign(event),signature:'0'.repeat(64)},key)),{code:'invalid_entitlement_signature'});assert.equal((await tx(()=>p.sync(actor,sign(event),key))).replayed,false);assert.equal((await tx(()=>p.sync(actor,sign(event),key))).replayed,true);assert.equal((await request('/siza/business/contacts')).status,200);assert.equal((await request('/siza/business/employees')).status,403);assert.equal((await request('/siza/business/specialty/consent/modules')).status,403);assert.equal((await request('/siza/business/employees',undefined,b)).status,200);await tx(()=>p.sync(actor,sign({...event,eventId:'event-two',revision:2,state:'canceled'}),key));assert.equal((await request('/siza/business/contacts')).status,403);await assert.rejects(tx(()=>p.sync(actor,sign({...event,eventId:'event-stale'}),key)),{code:'stale_entitlement_revision'});assert.equal((await tx(()=>p.sync(actor,sign(event),key))).replayed,true);});
