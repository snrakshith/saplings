import {NativeStoreFixture} from './native-store.ts';
import {DeliveryJobs} from './jobs.ts';
import {DeliveryObservations} from './observations.ts';
import {randomUUID,randomBytes} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {Principal} from '../../../../shared/identity.ts';
import type {RuntimeScope,RuntimeOperation,RuntimePlan,WebsitePlan,ArtifactManifest,MobileProjectProfile} from '../../../../shared/podium/delivery/index.ts';
import {jsonObject} from '../../../../shared/validation.ts';
import {HttpError} from '../../../app/errors.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {runtimePlan,ecsPreview,databasePreview,scheduledJobPreview,scopedNamespace,eksResources} from './runtime-plans.ts';
import {enforceRuntimeQuota,runtimeReservations,runtimeQuotaLimits} from './runtime-quota.ts';
import {websitePlan,artifactManifest,validDomain,domainChallenge,sha256} from './website-plan.ts';
import {mobileProfileInput,requireMobileProfile,sameMobileProfile} from './mobile-project-profile.ts';
import {verifyDomainTxt,type TxtLookup} from './domain-verification.ts';
import {LocalRuntime} from './local-runtime.ts';
import {WebsiteArtifacts} from './website-artifacts.ts';
import {FixtureArtifacts} from './fixture-artifacts.ts';
import {otaCandidateSelected} from './ota-cohort.ts';
import {rollbackOta} from './ota-rollback.ts';
import {collectAwsInventory,type Resource,type AwsService} from './aws-inventory-graph.ts';
import {attributeDeliveryPeriod} from './cost-attribution.ts';
import type {UsageRecord,ReviewedRateCard} from './cost-attribution.ts';
type Row=RuntimeOperation&RuntimeScope&{mode:'fixture';website?:WebsitePlan;artifact?:ArtifactManifest;kindLabel:string;events:{revision:number;status:string;actor:string;at:number}[]};
type Profile=MobileProjectProfile&RuntimeScope;
type Fence=RuntimeScope&{version:number};
type Selection=RuntimeScope&{key:string;operationId:string;revision:number;percent?:number;baselineId?:string|null};
type Domain=RuntimeScope&{domain:string;challenge:{name:string;value:string};status:'pending'|'verified';createdAt:number;verifiedAt?:number;fixtureTls?:{revision:number;state:'issued'|'revoked';issuedAt:number;expiresAt:number;actorId:string}};
const view=({tenantId:_tenant,...row}:Row)=>row;
const slug=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
function fail<T>(fn:()=>T):T{try{return fn();}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'invalid_delivery_input');}}
export class PodiumDelivery{
 readonly nativeStore:NativeStoreFixture;readonly jobs:DeliveryJobs;readonly observations:DeliveryObservations;
 readonly local:LocalRuntime;readonly websites:WebsiteArtifacts;readonly artifacts:FixtureArtifacts;readonly rows:Collection<Row>;readonly profiles:Collection<Profile>;readonly fences:Collection<Fence>;readonly selections:Collection<Selection>;readonly domains:Collection<Domain>;
 constructor(db:Db){this.nativeStore=new NativeStoreFixture(db);this.jobs=new DeliveryJobs(db);this.observations=new DeliveryObservations(db);this.local=new LocalRuntime(db);this.websites=new WebsiteArtifacts(db);this.artifacts=new FixtureArtifacts(db);this.rows=db.collection<Row>('sap_podium_delivery');this.profiles=db.collection<Profile>('sap_podium_mobile_profiles');this.fences=db.collection<Fence>('sap_podium_delivery_fences');this.selections=db.collection<Selection>('sap_podium_delivery_selections');this.domains=db.collection<Domain>('sap_podium_delivery_domains');}
 async initialize(){await Promise.all([this.nativeStore.initialize(),this.jobs.initialize(),this.observations.initialize(),this.local.initialize(),this.websites.initialize(),this.artifacts.initialize(),this.rows.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true}),this.profiles.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true}),this.fences.createIndex({tenantId:1,projectId:1,environment:1},{unique:true}),this.selections.createIndex({tenantId:1,projectId:1,environment:1,key:1},{unique:true}),this.domains.createIndex({tenantId:1,projectId:1,environment:1,domain:1},{unique:true}),this.domains.createIndex({domain:1},{unique:true,partialFilterExpression:{status:'verified'}})]);}
 async fence(scope:RuntimeScope){if(!transactionOptions().session)throw Error('Delivery mutations require transaction');await this.fences.updateOne(scope,{$inc:{version:1},$setOnInsert:scope},{...transactionOptions(),upsert:true});}
 async list(scope:RuntimeScope){const rows=await this.rows.find(scope,transactionOptions()).sort({createdAt:-1,id:1}).limit(200).toArray();return {mode:'fixture',items:rows.map(view),reservations:runtimeReservations(rows.filter(x=>x.kindLabel!=='website')),limits:runtimeQuotaLimits,selections:await this.selections.find(scope,{projection:{_id:0,tenantId:0},...transactionOptions()}).limit(200).toArray(),profiles:await this.profiles.find(scope,{projection:{_id:0,tenantId:0},...transactionOptions()}).limit(100).toArray(),domains:await this.domains.find(scope,{projection:{_id:0,tenantId:0},...transactionOptions()}).limit(100).toArray()};}
 async profile(scope:RuntimeScope,actor:Principal,raw:unknown){const input=fail(()=>mobileProfileInput(raw));await this.fence(scope);const old=await this.profiles.findOne({...scope,id:input.id},transactionOptions());if(old){const {tenantId:_t,projectId:_p,environment:_e,_id,...profile}=old;if(!sameMobileProfile(profile,input))throw new HttpError(409,'mobile_profile_immutable');return profile;}if(await this.profiles.countDocuments(scope,transactionOptions())>=100)throw new HttpError(409,'profile_limit');const row={...input,...scope,createdAt:Date.now(),createdBy:actor.userId};await this.profiles.insertOne(row,transactionOptions());return input;}
 async propose(scope:RuntimeScope,actor:Principal,raw:unknown){if(!jsonObject(raw))throw new HttpError(400,'invalid_delivery_input');await this.fence(scope);
 const rows=await this.rows.find(scope,transactionOptions()).limit(201).toArray();if(rows.length>=200)throw new HttpError(409,'delivery_limit');
 let plan:RuntimePlan,website:WebsitePlan|undefined,artifact:ArtifactManifest|undefined,kindLabel:string;
 if(raw.kind==='website'){
 if(!slug(raw.name))throw new HttpError(400,'invalid_delivery_input');website=fail(()=>websitePlan(raw.spec));artifact=fail(()=>artifactManifest(raw.files));plan={kind:'container',name:raw.name,spec:{}};kindLabel='website';
 }else{
 plan=fail(()=>runtimePlan(raw,scope));kindLabel=plan.kind;
 if(plan.kind!=='mobile')await this.local.check(scope,plan);
 if(plan.kind==='mobile'){if(plan.spec.releaseKind==='ota'&&plan.spec.framework!=='expo')throw new HttpError(400,'ota_requires_expo');const profile=typeof plan.spec.profileId==='string'?await this.profiles.findOne({...scope,id:plan.spec.profileId},transactionOptions()):null;if(!profile)throw new HttpError(409,'mobile_profile_required');fail(()=>requireMobileProfile(plan,profile));}
 try{enforceRuntimeQuota(rows.filter(x=>x.kindLabel!=='website'),plan);}catch{throw new HttpError(409,'runtime_quota_exceeded');}
 }
 const now=Date.now(),row:Row={...scope,id:randomUUID(),plan,kindLabel,mode:'fixture',status:'proposed',revision:1,requestedBy:actor.userId,approvedBy:null,createdAt:now,updatedAt:now,outcome:null,events:[{revision:1,status:'proposed',actor:actor.userId,at:now}],...(website?{website,artifact}:{})};
 await this.rows.insertOne(row,transactionOptions());return view(row);
 }
 async stageWebsite(scope:RuntimeScope,actor:Principal,id:string,raw:unknown){
 if(!jsonObject(raw)||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision))throw new HttpError(400,'invalid_website_artifacts');await this.fence(scope);const row=await this.rows.findOne({...scope,id:{$eq:id},kindLabel:'website',status:'proposed',revision:raw.revision,requestedBy:actor.userId},transactionOptions());if(!row?.artifact)throw new HttpError(409,'website_staging_denied');return this.websites.stage(scope,id,row.artifact,raw.files);
 }
 async websiteEvidence(scope:RuntimeScope,id:string){const row=await this.rows.findOne({...scope,id:{$eq:id},kindLabel:'website'},transactionOptions());if(!row?.artifact)throw new HttpError(404,'website_not_found');return this.websites.evidence(scope,id,row.artifact);}
 async stageMobile(scope:RuntimeScope,actor:Principal,id:string,raw:unknown){if(!jsonObject(raw)||!Number.isSafeInteger(raw.revision))throw new HttpError(400,'invalid_mobile_export');await this.fence(scope);const row=await this.rows.findOne({...scope,id:{$eq:id},kindLabel:'mobile',status:'proposed',revision:Number(raw.revision),requestedBy:actor.userId},transactionOptions());if(!row)throw new HttpError(409,'mobile_export_staging_denied');return this.artifacts.inputs.stage(scope,row,raw);}
 async domainObservation(scope:RuntimeScope,value:unknown,lookup?:TxtLookup){if(typeof value!=='string'||!validDomain(value))throw new HttpError(400,'invalid_domain');const row=await this.domains.findOne({...scope,domain:{$eq:value}},transactionOptions());if(!row)throw new HttpError(404,'domain_not_found');if(!await verifyDomainTxt(row.challenge,lookup))throw new HttpError(409,'domain_proof_mismatch');return {domain:row.domain,challenge:row.challenge,observedAt:Date.now()};}
 async confirmDomain(scope:RuntimeScope,proof:{domain:string;challenge:{name:string;value:string};observedAt:number}){await this.fence(scope);if(Date.now()-proof.observedAt>30000)throw new HttpError(409,'domain_proof_expired');try{const row=await this.domains.findOneAndUpdate({...scope,domain:{$eq:proof.domain},'challenge.name':{$eq:proof.challenge.name},'challenge.value':{$eq:proof.challenge.value}},{$set:{status:'verified',verifiedAt:proof.observedAt}},{...transactionOptions(),returnDocument:'after'});if(!row)throw new HttpError(409,'domain_proof_conflict');return {domain:row.domain,status:row.status,verifiedAt:row.verifiedAt,tlsProvisioned:false};}catch(e){if(typeof e==='object'&&e&&'code'in e&&e.code===11000)throw new HttpError(409,'domain_already_verified');throw e;}}
 async fixtureTls(scope:RuntimeScope,actor:Principal,raw:unknown){
 if(!['development','test'].includes(scope.environment)||!jsonObject(raw)||typeof raw.domain!=='string'||!validDomain(raw.domain)||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision)||raw.revision<0||!['issue','revoke'].includes(String(raw.action)))throw new HttpError(400,'invalid_fixture_tls');
 await this.fence(scope);
 const filter={...scope,domain:{$eq:raw.domain},status:'verified' as const};
 const row=await this.domains.findOne(filter,transactionOptions());
 if(!row||!row.verifiedAt)throw new HttpError(409,'verified_domain_required');
 const old=row.fixtureTls,revision=old?.revision??0,now=Date.now();
 if(revision!==raw.revision||raw.action==='revoke'&&old?.state!=='issued'||raw.action==='issue'&&old?.state==='issued'&&old.expiresAt>now)throw new HttpError(409,'fixture_tls_revision_conflict');
 const fixtureTls={revision:revision+1,state:raw.action==='issue'?'issued' as const:'revoked' as const,issuedAt:raw.action==='issue'?now:old!.issuedAt,expiresAt:raw.action==='issue'?now+90*86400000:old!.expiresAt,actorId:actor.userId};
 const result=await this.domains.updateOne({...filter,...(old?{'fixtureTls.revision':revision}:{fixtureTls:{$exists:false}})},{$set:{fixtureTls}},transactionOptions());
 if(!result.modifiedCount)throw new HttpError(409,'fixture_tls_revision_conflict');
 return {domain:row.domain,...fixtureTls,mode:'fixture',tlsProvisioned:false,providerVerified:false};
 }
 async transition(scope:RuntimeScope,actor:Principal,id:string,raw:unknown){if(!jsonObject(raw)||!Number.isSafeInteger(raw.revision)||!['approve','execute','cancel'].includes(String(raw.action)))throw new HttpError(400,'invalid_delivery_transition');await this.fence(scope);const filter={...scope,id:{$eq:id}};const row=await this.rows.findOne(filter,transactionOptions());if(!row)throw new HttpError(404,'delivery_not_found');if(row.revision!==raw.revision)throw new HttpError(409,'delivery_revision_conflict');
 const action=raw.action,now=Date.now();let status:Row['status'],approvedBy=row.approvedBy,outcome=row.outcome;
 if(action==='approve'&&row.status==='proposed'&&actor.userId!==row.requestedBy){status='approved';approvedBy=actor.userId;}
 else if(action==='execute'&&row.status==='approved'&&actor.userId===row.approvedBy&&raw.confirm===id){
 const running=await this.rows.findOneAndUpdate({...filter,revision:row.revision,status:'approved'},{$set:{status:'running',updatedAt:now},$inc:{revision:1},$push:{events:{revision:row.revision+1,status:'running',actor:actor.userId,at:now}}},{...transactionOptions(),returnDocument:'after'});
 if(!running)throw new HttpError(409,'delivery_revision_conflict');
 if(row.kindLabel==='website'&&(!row.artifact||!await this.websites.verify(scope,id,row.artifact)))throw new HttpError(409,'website_artifact_conflict');
 if(row.kindLabel==='mobile'&&row.plan.spec.releaseKind==='ota')await this.artifacts.stage(scope,running,async()=>!!await this.rows.findOne({...filter,status:'running',revision:running.revision},transactionOptions()));
 if(row.kindLabel==='mobile'&&row.plan.spec.releaseKind==='native')await this.nativeStore.dispatch(scope,running,actor);
 if(row.kindLabel!=='website'&&row.kindLabel!=='mobile')await this.local.apply(scope,running);
 const done=await this.rows.findOneAndUpdate({...filter,revision:running.revision,status:'running'},{$set:{status:'succeeded',outcome:'fixture-only: verified local execution receipt; no external provider',updatedAt:Date.now()},$inc:{revision:1},$push:{events:{revision:running.revision+1,status:'succeeded',actor:actor.userId,at:Date.now()}}},{...transactionOptions(),returnDocument:'after'});
 if(!done)throw new HttpError(409,'delivery_revision_conflict');return view(done);
 }
 else if(action==='cancel'&&['proposed','approved'].includes(row.status)){status='cancelled';}
 else throw new HttpError(409,'delivery_transition_denied');
 const revision=row.revision+1;const next=await this.rows.findOneAndUpdate({...filter,revision:row.revision},{$set:{status,approvedBy,outcome,updatedAt:now,revision},$push:{events:{revision,status,actor:actor.userId,at:now}}},{...transactionOptions(),returnDocument:'after'});if(!next)throw new HttpError(409,'delivery_revision_conflict');return view(next);
 }
 async select(scope:RuntimeScope,actor:Principal,id:string,expected:number,percent=100){await this.fence(scope);const row=await this.rows.findOne({...scope,id:{$eq:id},status:'succeeded'},transactionOptions());if(!row||row.requestedBy===actor.userId||!['website','mobile'].includes(row.kindLabel))throw new HttpError(409,'selection_denied');
 if(row.kindLabel==='website'&&(!row.artifact||!await this.websites.verify(scope,row.id,row.artifact)))throw new HttpError(409,'website_artifact_conflict');
 if(row.kindLabel==='mobile'&&row.plan.spec.releaseKind==='ota'&&!await this.artifacts.verify(scope,row))throw new HttpError(409,'ota_evidence_unavailable');
 if(row.kindLabel==='mobile'&&row.plan.spec.releaseKind==='native'&&!(await this.nativeStore.status(scope,row)).fixtureVerified)throw new HttpError(409,'native_store_evidence_unavailable');
 const s=row.plan.spec,key=row.kindLabel==='website'?JSON.stringify(['website',row.plan.name,row.website?.preview??null]):JSON.stringify(['mobile',s.profileId,s.repository,s.platform,s.channel,s.runtimeVersion??'native']);
 const current=await this.selections.findOne({...scope,key},transactionOptions());if((current?.revision??0)!==expected)throw new HttpError(409,'selection_revision_conflict');
 const staged=row.kindLabel==='mobile'&&s.releaseKind==='ota'&&['development','test'].includes(scope.environment);
 if(!Number.isSafeInteger(percent)||percent<0||percent>100||percent!==100&&!staged)throw new HttpError(400,'invalid_rollout_percent');
 const priorPercent=current?.percent??100;
 if(current&&current.operationId!==id&&priorPercent<100&&current.baselineId!==id)throw new HttpError(409,'active_rollout_requires_resolution');
 const baselineId=current?.operationId===id?current.baselineId??null:current?.operationId??null;
 if(percent<100&&(!baselineId||baselineId===id||current?.baselineId===id))throw new HttpError(409,'rollout_baseline_required');
 if(percent<100){const baseline=await this.rows.findOne({...scope,id:{$eq:baselineId!},status:'succeeded'},transactionOptions());if(!baseline||!await this.artifacts.verify(scope,baseline))throw new HttpError(409,'rollout_baseline_unavailable');}
 if(current?.operationId===id&&priorPercent===percent)return {key,operationId:id,revision:expected,percent,baselineId,mode:'fixture'};
 const next=await this.selections.findOneAndUpdate({...scope,key,revision:expected},{$set:{operationId:id,percent,baselineId:percent===100?null:baselineId},$setOnInsert:{...scope,key},$inc:{revision:1}},{...transactionOptions(),upsert:expected===0,returnDocument:'after'});if(!next)throw new HttpError(409,'selection_revision_conflict');return {key,operationId:id,revision:next.revision,percent,baselineId:next.baselineId,mode:'fixture'};
 }
 async rollback(scope:RuntimeScope,actor:Principal,targetId:string,currentId:string,expected:number){
 await this.fence(scope);const target=await this.rows.findOne({...scope,id:{$eq:targetId}},transactionOptions()),current=await this.rows.findOne({...scope,id:{$eq:currentId}},transactionOptions());
 if(!target||!current)throw new HttpError(404,'delivery_not_found');
 const s=target.plan.spec,key=JSON.stringify(['mobile',s.profileId,s.repository,s.platform,s.channel,s.runtimeVersion??'native']);
 try{return {...await rollbackOta({get:async()=>this.selections.findOne({...scope,key},transactionOptions()),authorize:async()=>actor.tenantId===scope.tenantId&&['owner','admin'].includes(actor.role),verify:async()=>this.artifacts.verify(scope,target),select:async(_s,_key,revision,id)=>!!(await this.selections.updateOne({...scope,key,revision,operationId:currentId},{$set:{operationId:id,percent:100,baselineId:null},$inc:{revision:1}},transactionOptions())).modifiedCount},scope,current,target,expected,actor.userId,new AbortController().signal),mode:'fixture'};}catch{throw new HttpError(409,'ota_rollback_denied');}
 }
 async simulateRollout(scope:RuntimeScope,id:string,device:unknown){
 if(!['development','test'].includes(scope.environment)||typeof device!=='string'||!/^[a-zA-Z0-9_-]{16,128}$/.test(device))throw new HttpError(400,'invalid_fixture_device');
 const row=await this.rows.findOne({...scope,id:{$eq:id},kindLabel:'mobile',status:'succeeded'},transactionOptions());
 if(!row||row.plan.spec.releaseKind!=='ota')throw new HttpError(404,'ota_evidence_not_found');
 const s=row.plan.spec,key=JSON.stringify(['mobile',s.profileId,s.repository,s.platform,s.channel,s.runtimeVersion??'native']);
 const selection=await this.selections.findOne({...scope,key,operationId:id},transactionOptions());
 if(!selection)throw new HttpError(404,'selection_not_found');
 const selected=otaCandidateSelected(JSON.stringify([scope.tenantId,scope.projectId,scope.environment,key]),device,selection.percent??100)?id:selection.baselineId;
 const target=selected?await this.rows.findOne({...scope,id:{$eq:selected},status:'succeeded'},transactionOptions()):null;
 if(!target||!await this.artifacts.verify(scope,target))throw new HttpError(409,'ota_evidence_unavailable');
 return {operationId:target.id,revision:selection.revision,percent:selection.percent??100,mode:'fixture',providerVerified:false};
 }
 async nativeStoreStatus(scope:RuntimeScope,id:string){
 const row=await this.rows.findOne({...scope,id:{$eq:id},kindLabel:'mobile','plan.spec.releaseKind':'native'},transactionOptions());
 if(!row)throw new HttpError(404,'native_release_not_found');return this.nativeStore.status(scope,row);
 }
 async changeNativeStore(scope:RuntimeScope,actor:Principal,id:string,raw:unknown){
 await this.fence(scope);const row=await this.rows.findOne({...scope,id:{$eq:id},kindLabel:'mobile','plan.spec.releaseKind':'native'},transactionOptions());
 if(!row)throw new HttpError(404,'native_release_not_found');return this.nativeStore.change(scope,row,actor,raw);
 }
 async diagnostics(scope:RuntimeScope,id:string){
 const row=await this.rows.findOne({...scope,id:{$eq:id}},transactionOptions());if(!row)throw new HttpError(404,'delivery_not_found');
 const artifactVerified=row.kindLabel==='website'?!!row.artifact&&await this.websites.verify(scope,id,row.artifact):row.kindLabel==='mobile'&&row.plan.spec.releaseKind==='ota'?await this.artifacts.verify(scope,row):null;
 return {id:row.id,revision:row.revision,status:row.status,kind:row.kindLabel,events:row.events.map(({revision,status,at})=>({revision,status,at})),artifactVerified,...(row.kindLabel==='mobile'&&row.plan.spec.releaseKind==='native'?{nativeStore:await this.nativeStore.status(scope,row)}:{}),mode:'fixture',providerVerified:false};
 }
 async websiteDownload(scope:RuntimeScope,id:string,path:unknown){const row=await this.rows.findOne({...scope,id:{$eq:id},kindLabel:'website',status:'succeeded'},transactionOptions());if(!row?.artifact||!await this.websites.verify(scope,id,row.artifact))throw new HttpError(404,'website_artifact_unavailable');return this.websites.download(scope,id,path);}
 async otaDownload(scope:RuntimeScope,id:string,key:unknown){const row=await this.rows.findOne({...scope,id:{$eq:id},kindLabel:'mobile',status:'succeeded'},transactionOptions());if(!row||!await this.artifacts.verify(scope,row))throw new HttpError(404,'ota_evidence_not_found');return this.artifacts.download(scope,id,key);}
 async inventory(raw:unknown){
 if(!jsonObject(raw)||typeof raw.account!=='string'||!/^\d{12}$/.test(raw.account)||typeof raw.region!=='string'||! /^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(raw.region)||!Array.isArray(raw.items)||raw.items.length>500)throw new HttpError(400,'invalid_inventory_fixture');
 const scope={account:raw.account,region:raw.region},services=['vpc','subnet','ec2','eks','rds'],items:Resource[]=[];
 for(const item of raw.items){if(!jsonObject(item)||typeof item.id!=='string'||! /^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,255}$/.test(item.id)||typeof item.service!=='string'||!services.includes(item.service)||!Array.isArray(item.dependencies)||item.dependencies.length>50||!item.dependencies.every(x=>typeof x==='string'&&x.length<=256))throw new HttpError(400,'invalid_inventory_fixture');items.push({...scope,id:item.id,service:item.service as AwsService,dependencies:item.dependencies as string[]});}
 try{const graph=await collectAwsInventory(async(_scope,service,limit,cursor)=>{const all=items.filter(x=>x.service===service),offset=cursor?Number(cursor):0;return {items:all.slice(offset,offset+limit),next:offset+limit<all.length?String(offset+limit):null};},scope);return {...graph,mode:'fixture',providerVerified:false};}catch{throw new HttpError(400,'invalid_inventory_fixture');}
 }
 async domain(scope:RuntimeScope,value:unknown){if(typeof value!=='string'||!validDomain(value))throw new HttpError(400,'invalid_domain');await this.fence(scope);const old=await this.domains.findOne({...scope,domain:value},transactionOptions());if(old)return {domain:old.domain,challenge:old.challenge,status:old.status};if(await this.domains.countDocuments(scope,transactionOptions())>=100)throw new HttpError(409,'domain_limit');const row:Domain={...scope,domain:value,challenge:domainChallenge(value,randomBytes(32).toString('hex')),status:'pending',createdAt:Date.now()};await this.domains.insertOne(row,transactionOptions());return {domain:value,challenge:row.challenge,status:row.status};}
 preview(scope:RuntimeScope,raw:unknown){const plan=fail(()=>runtimePlan(raw,scope));const rendered=fail(()=>plan.kind==='database'?databasePreview(scope,plan):plan.kind==='scheduled-job'?scheduledJobPreview(scope,plan):plan.kind==='container'?(plan.spec.target==='ecs'?ecsPreview(scope,plan):{namespace:scopedNamespace(scope),resources:eksResources(plan),desired:plan.spec,applied:false}):{desired:plan.spec,applied:false});return {plan,rendered,applied:false};}
 cost(scope:RuntimeScope,raw:unknown){if(!jsonObject(raw)||!Array.isArray(raw.usage)||!jsonObject(raw.card)||!jsonObject(raw.period))throw new HttpError(400,'invalid_cost_input');const usage=raw.usage.map(x=>{if(!jsonObject(x)||Object.hasOwn(x,'scope'))throw new HttpError(400,'invalid_cost_input');return {...x,scope} as unknown as UsageRecord;});return {...fail(()=>attributeDeliveryPeriod(scope,usage,raw.card as unknown as ReviewedRateCard,raw.period as unknown as {start:number;end:number})),mode:'fixture',providerVerified:false};}
}
