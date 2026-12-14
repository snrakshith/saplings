import {createHash,randomUUID} from 'node:crypto';
import type {Db,Collection} from 'mongodb';
import type {Principal} from '../../../../shared/identity.ts';
import type {Repositories} from '../../../db/contracts.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import {jsonObject} from '../../../../shared/validation.ts';
import {canWorkspace} from '../../../../shared/workspace-access.ts';
import {courseSections} from '../../../../shared/learning.ts';
type Media={tenantId:string;id:string;courseId:string;sectionId:string;name:string;mime:string;size:number;sha256:string;base64:string;preview:boolean};
const info=({id,sectionId,name,mime,size,sha256,preview}:Media)=>({id,sectionId,name,mime,size,sha256,preview});
function mimeOf(b:Buffer){if(b.subarray(0,5).toString()==='%PDF-')return 'application/pdf';if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';if(b.length>4&&b[0]===255&&b[1]===216&&b[b.length-2]===255&&b[b.length-1]===217)return 'image/jpeg';if(b.length>12&&b.toString('ascii',4,8)==='ftyp')return 'video/mp4';return null;}
export class LearningMedia{
 readonly rows:Collection<Media>;
 constructor(db:Db){this.rows=db.collection('sap_lms_media');}
 async initialize(){await this.rows.createIndex({tenantId:1,courseId:1,id:1},{unique:true});}
 async attach(actor:Principal,repos:Repositories,courseId:string,revision:number,sectionId:string,fileId:string,preview:boolean){
  if(actor.role==='viewer')throw new HttpError(403,'forbidden');
  const course=await repos.learning.course(actor,courseId,'draft');if(course.revision!==revision)throw new HttpError(409,'revision_conflict');
  const exists=Array.isArray(course.data.chapters)?course.data.chapters.some(c=>jsonObject(c)&&!c.deletedAt&&Array.isArray(c.sections)&&c.sections.some(s=>jsonObject(s)&&s.id===sectionId&&!s.deletedAt)):courseSections(course.data).some(s=>s.id===sectionId);
  if(!exists)throw new HttpError(404,'section_not_found');
  const file=await repos.vaulta.download(actor,fileId,true),bytes=Buffer.from(file.base64,'base64'),mime=mimeOf(bytes);
  if(!mime||bytes.length>8*1024*1024)throw new HttpError(400,'invalid_learning_media');
  const filter={tenantId:actor.tenantId,courseId};if(await this.rows.countDocuments(filter,transactionOptions())>=40)throw new HttpError(409,'learning_media_limit');
  const row:Media={...filter,id:randomUUID(),sectionId,name:file.name,mime,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),base64:file.base64,preview};
  await this.rows.insertOne(row,transactionOptions());return info(row);
 }
 async remove(actor:Principal,repos:Repositories,courseId:string,id:string,revision:number){if(actor.role==='viewer')throw new HttpError(403,'forbidden');const course=await repos.learning.course(actor,courseId,'draft');if(course.revision!==revision)throw new HttpError(409,'revision_conflict');if(!(await this.rows.deleteOne({tenantId:actor.tenantId,courseId,id},transactionOptions())).deletedCount)throw new HttpError(404,'media_not_found');return {removed:true};}
 async allowed(actor:Principal,repos:Repositories,courseId:string){
  const course=await repos.siza.get(actor.tenantId,'lms',courseId);if(!course||course.state!=='published'&&!(canWorkspace(actor,'LMS','write')&&course.state==='draft'))throw new HttpError(404,'course_not_found');
  if(course.state==='draft')return {tenantId:actor.tenantId,courseId};
  const enrolled=await repos.learning.enrollments.findOne({tenantId:actor.tenantId,courseId,userId:actor.userId},transactionOptions());
  const approved=!!enrolled&&(course.data.enrollmentApproval!==true||enrolled.approved===true);
  return {tenantId:actor.tenantId,courseId,sectionId:{$in:courseSections(course.data).map(s=>s.id)},...(approved?{}:{preview:true})};
 }
 async list(actor:Principal,repos:Repositories,courseId:string){return (await this.rows.find(await this.allowed(actor,repos,courseId),{projection:{base64:0}}).limit(40).toArray()).map(info);}
 async read(actor:Principal,repos:Repositories,courseId:string,id:string){const row=await this.rows.findOne({...await this.allowed(actor,repos,courseId),id:{$eq:id}});if(!row)throw new HttpError(404,'media_not_found');const bytes=Buffer.from(row.base64,'base64');if(bytes.length!==row.size||createHash('sha256').update(bytes).digest('hex')!==row.sha256)throw new HttpError(409,'media_integrity_conflict');return {...info(row),base64:row.base64};}
}
