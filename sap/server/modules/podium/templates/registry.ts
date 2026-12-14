import type {Collection,Db} from 'mongodb';
import {createHash} from 'node:crypto';
import {registerVersion,transitionVersion,packageRequirements,compatibility as assessCompatibility,dependencyGraph,migrationGuidance} from '../../../../shared/podium/templates/core.mjs';
import type {Version} from '../../../../shared/podium/templates/core.mjs';
import {reviewEvidence,verifyReviewEvidence,eligibleReviewedVersion,snapshotEvidence} from '../../../../shared/podium/templates/review-evidence.mjs';
import {generateTemplate} from './generate.ts';
import {createCatalog} from './generator/catalog.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import type {Principal} from '../../../../shared/identity.ts';
import {jsonObject} from '../../../../shared/validation.ts';
type Row=Version&{tenantId:string;applicationName:string;archiveSha256:string;useCount:number};
const semver=(v:unknown):v is string=>typeof v==='string'&&/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v);
const admin=(actor:Principal)=>{if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');return {id:actor.userId,role:'admin'};};
const view=(row:Row)=>({id:row.id,version:row.version,state:row.state,revision:row.revision,applicationName:row.applicationName,archiveSha256:row.archiveSha256,digest:row.digest,reviewSha256:row.evidence?.reviewSha256,approvedReviewSha256:row.approvedReviewSha256,createdBy:row.createdBy,approvedBy:row.approvedBy,createdAt:row.createdAt,useCount:row.useCount,guidance:row.guidance,successor:row.successor,runtime:row.evidence?.runtime,compatibility:row.evidence?.compatibility});
export class PodiumTemplateRegistry{
 readonly rows:Collection<Row>;
 constructor(db:Db){this.rows=db.collection<Row>('sap_podium_template_versions');}
 async initialize(){await this.rows.createIndex({tenantId:1,id:1,version:1},{unique:true});}
 async list(actor:Principal){admin(actor);return (await this.rows.find({tenantId:actor.tenantId},transactionOptions()).sort({createdAt:-1,id:1,version:1}).limit(100).toArray()).map(view);}
 async register(actor:Principal,input:unknown){
 const owner=admin(actor);
 if(!jsonObject(input)||Object.keys(input).some(k=>!['category','name','version','archiveSha256'].includes(k))||typeof input.category!=='string'||typeof input.name!=='string'||!semver(input.version)||typeof input.archiveSha256!=='string'||!/^[a-f0-9]{64}$/.test(input.archiveSha256))throw new HttpError(400,'invalid_template_version');
 const generated=generateTemplate(input.category,{name:input.name,foundation:input.category==='mobile-saas'?'local':'starter'});
 if(generated.sha256!==input.archiveSha256)throw new HttpError(409,'archive_digest_conflict');
 if(await this.rows.countDocuments({tenantId:actor.tenantId},transactionOptions())>=30)throw new HttpError(409,'template_registry_limit');
 const catalog=createCatalog();
 const requirements=packageRequirements(generated.plan);
 const packages=catalog.packages();
 const compatibility=assessCompatibility(generated.plan,packages);
 // Source commit identifies the original input checkout, not registry installation or deployment.
 const source=snapshotEvidence({sourceCommit:'34e5c9d2c41d3102dbcfcae1cab881e5e6453871',packages,archiveSha256:generated.sha256});
 const evidence=reviewEvidence(generated.plan,input.category,source,compatibility,dependencyGraph(generated.plan,packages));
 const filter={tenantId:actor.tenantId,id:input.category,version:input.version};
 if(await this.rows.findOne(filter,transactionOptions()))throw new HttpError(409,'template_version_exists');
 const row:Row={...registerVersion([],{id:input.category,version:input.version,digest:evidence.planSha256,plan:generated.plan,evidence},owner,Date.now()),tenantId:actor.tenantId,applicationName:input.name,archiveSha256:generated.sha256,useCount:0};
 try{await this.rows.insertOne(row,transactionOptions());}catch(err){if(typeof err==='object'&&err&&'code'in err&&err.code===11000)throw new HttpError(409,'template_version_exists');throw err;}
 return view(row);
 }
 async transition(actor:Principal,id:string,version:string,input:unknown){
 const owner=admin(actor);
 if(!semver(version)||!jsonObject(input)||Object.keys(input).some(k=>!['action','expectedRevision','reviewSha256','guidance','successor'].includes(k))||typeof input.action!=='string'||!['approve','deprecate','retire'].includes(input.action)||typeof input.expectedRevision!=='number'||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<1)throw new HttpError(400,'invalid_template_transition');
 const filter={tenantId:actor.tenantId,id:{$eq:id},version:{$eq:version}};
 const row=await this.rows.findOne(filter,transactionOptions());if(!row)throw new HttpError(404,'template_version_not_found');
 if(row.revision!==input.expectedRevision)throw new HttpError(409,'template_revision_conflict');
 let next:Row;
 try{
 const changed=transitionVersion(row,input.action,owner,input.expectedRevision,Date.now(),{guidance:input.guidance,successor:input.successor});
 next={...row,...changed};
 if(input.action==='approve'){
 const evidence=verifyReviewEvidence(row.plan,row.id,row.evidence);
 if(input.reviewSha256!==evidence.reviewSha256)throw Error('review mismatch');
 next.approvedReviewSha256=evidence.reviewSha256;
 if(!eligibleReviewedVersion(next))throw Error('review mismatch');
 }
 }catch{throw new HttpError(409,'template_transition_denied');}
 if(input.action==='deprecate'&&next.successor){const successor=await this.rows.findOne({tenantId:actor.tenantId,id:row.id,version:next.successor,state:'approved'},transactionOptions());if(!successor)throw new HttpError(409,'successor_not_approved');}
 const {_id,...replacement}=next as Row&{_id?:unknown};
 const changed=await this.rows.replaceOne({...filter,revision:row.revision,useCount:row.useCount},replacement,transactionOptions());if(!changed.modifiedCount)throw new HttpError(409,'template_revision_conflict');
 return view(next);
 }
 async migration(actor:Principal,id:string,from:string,to:string){
 admin(actor);if(!semver(from)||!semver(to)||from===to)throw new HttpError(400,'invalid_template_version');
 const rows=await this.rows.find({tenantId:actor.tenantId,id:{$eq:id},version:{$in:[from,to]}},transactionOptions()).toArray();const old=rows.find(r=>r.version===from),next=rows.find(r=>r.version===to);if(!old||!next||!eligibleReviewedVersion(next))throw new HttpError(409,'migration_target_unavailable');
 try{return migrationGuidance(old,next);}catch{throw new HttpError(409,'migration_target_unavailable');}
 }
 async consume(actor:Principal,id:string,version:string,name:string,archiveSha256:string){
 admin(actor);if(!semver(version))throw new HttpError(400,'invalid_template_version');
 const filter={tenantId:actor.tenantId,id:{$eq:id},version:{$eq:version}};
 const row=await this.rows.findOne(filter,transactionOptions());
 if(!row||row.applicationName!==name||row.archiveSha256!==archiveSha256||!eligibleReviewedVersion(row))throw new HttpError(409,'reviewed_template_required');
 if(createHash('sha256').update(JSON.stringify(row.plan)).digest('hex')!==row.digest)throw new HttpError(409,'reviewed_template_required');
 const changed=await this.rows.updateOne({...filter,state:'approved',revision:row.revision,useCount:row.useCount},{$inc:{useCount:1}},transactionOptions());if(!changed.modifiedCount)throw new HttpError(409,'template_revision_conflict');
 return row;
 }
}
