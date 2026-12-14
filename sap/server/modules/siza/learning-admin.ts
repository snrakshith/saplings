import {randomUUID} from 'node:crypto';
import type {Db,Collection} from 'mongodb';
import type {Principal} from '../../../shared/identity.ts';
import type {Question} from '../../../shared/learning.ts';
import type {Repositories} from '../../db/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
interface Cohort {tenantId:string;id:string;courseId:string;name:string;members:string[];createdAt:Date;state?:'active'|'archived';revision?:number}
interface Attendance {tenantId:string;cohortId:string;session:string;userId:string;present:boolean;updatedAt:Date}
interface BankQuestion extends Question {tenantId:string;id:string;name:string}
interface Assignment {tenantId:string;id:string;courseId:string;cohortId:string;taskId:string;userId:string}
export class LearningAdmin{
 readonly cohorts:Collection<Cohort>;readonly attendance:Collection<Attendance>;readonly bank:Collection<BankQuestion>;readonly assignments:Collection<Assignment>;
 constructor(db:Db){this.cohorts=db.collection<Cohort>('sap_learning_cohorts');this.attendance=db.collection<Attendance>('sap_learning_attendance');this.bank=db.collection<BankQuestion>('sap_learning_bank');this.assignments=db.collection<Assignment>('sap_learning_assignments');}
 async initialize(){await Promise.all([this.cohorts.createIndex({tenantId:1,id:1},{unique:true}),this.cohorts.createIndex({tenantId:1,courseId:1}),this.attendance.createIndex({tenantId:1,cohortId:1,session:1,userId:1},{unique:true}),this.bank.createIndex({tenantId:1,id:1},{unique:true}),this.assignments.createIndex({tenantId:1,cohortId:1,id:1,userId:1},{unique:true})]);}
 async createCohort(actor:Principal,repos:Repositories,courseId:string,name:string){
  if(!await repos.siza.get(actor.tenantId,'lms',courseId))throw new HttpError(404,'course_not_found');
  const row={tenantId:actor.tenantId,id:randomUUID(),courseId,name,members:[],createdAt:new Date(),state:'active' as const,revision:1};await this.cohorts.insertOne(row,transactionOptions());return {id:row.id,courseId,name,state:row.state,revision:row.revision};
 }
 async cohort(tenantId:string,id:string){const row=await this.cohorts.findOne({tenantId,id:{$eq:id}},transactionOptions());if(!row)throw new HttpError(404,'cohort_not_found');return row;}
 async changeCohort(actor:Principal,id:string,expectedRevision:number,state:'active'|'archived',name?:string){
  const row=await this.cohort(actor.tenantId,id),revision=row.revision??1;
  if(revision!==expectedRevision)throw new HttpError(409,'cohort_revision_conflict');
  const result=await this.cohorts.updateOne({tenantId:actor.tenantId,id:{$eq:id},...(row.revision===undefined?{revision:{$exists:false}}:{revision})},{$set:{state,revision:revision+1,...(name===undefined?{}:{name})}},transactionOptions());
  if(!result.modifiedCount)throw new HttpError(409,'cohort_revision_conflict');
  return {id,state,name:name??row.name,revision:revision+1};
 }
 async activeCohort(actor:Principal,id:string){
  const row=await this.cohort(actor.tenantId,id);
  if(row.state==='archived')throw new HttpError(409,'cohort_archived');
  const revision=row.revision??1;
  const result=await this.cohorts.updateOne({tenantId:actor.tenantId,id:{$eq:id},...(row.revision===undefined?{revision:{$exists:false}}:{revision})},{$set:{revision:revision+1,state:'active'}},transactionOptions());
  if(!result.modifiedCount)throw new HttpError(409,'cohort_revision_conflict');
  return row;
 }
 async setMember(actor:Principal,repos:Repositories,id:string,userId:string,enabled:boolean){
  const row=await this.activeCohort(actor,id);
  if(enabled&&!(await repos.identity.members(actor.tenantId)).some(m=>m.userId===userId&&m.active))throw new HttpError(400,'invalid_learner');
  if(enabled&&row.members.length>=100&&!row.members.includes(userId))throw new HttpError(409,'cohort_limit');
  await this.cohorts.updateOne({tenantId:actor.tenantId,id:{$eq:id}},enabled?{$addToSet:{members:userId}}:{$pull:{members:userId}},transactionOptions());
  return {enabled};
 }
 async list(actor:Principal,courseId:string){return this.cohorts.find({tenantId:actor.tenantId,courseId:{$eq:courseId}},{projection:{_id:0,tenantId:0}}).limit(100).toArray();}
 async mark(actor:Principal,id:string,session:string,userId:string,present:boolean){
  const row=await this.activeCohort(actor,id);if(!row.members.includes(userId))throw new HttpError(400,'not_in_cohort');
  const filter={tenantId:actor.tenantId,cohortId:id,session,userId};
  await this.attendance.updateOne({tenantId:actor.tenantId,cohortId:{$eq:id},session:{$eq:session},userId:{$eq:userId}},{$set:{present,updatedAt:new Date()},$setOnInsert:filter},{...transactionOptions(),upsert:true});return {present};
 }
 async report(actor:Principal,id:string){const row=await this.cohort(actor.tenantId,id);return {members:row.members,state:row.state??'active',revision:row.revision??1,attendance:await this.attendance.find({tenantId:actor.tenantId,cohortId:{$eq:id}},{projection:{_id:0,tenantId:0}}).sort({session:-1,userId:1}).limit(500).toArray()};}
 async addQuestion(actor:Principal,name:string,question:Question){const row={tenantId:actor.tenantId,id:randomUUID(),name,...question};await this.bank.insertOne(row,transactionOptions());return {id:row.id,name};}
 async listBank(actor:Principal){return this.bank.find({tenantId:actor.tenantId},{projection:{_id:0,tenantId:0}}).sort({name:1,id:1}).limit(200).toArray();}
 async configure(actor:Principal,repos:Repositories,courseId:string,ids:string[],passPercent:number){
  const rows=await this.bank.find({tenantId:actor.tenantId,id:{$in:ids}},transactionOptions()).toArray();
  if(rows.length!==ids.length)throw new HttpError(400,'invalid_bank_question');
  const questions=ids.map(id=>{const q=rows.find(x=>x.id===id)!;return {prompt:q.prompt,choices:q.choices,correct:q.correct};});
  return repos.learning.setAssessment(actor,courseId,{questions,passPercent});
 }
 async assign(actor:Principal,repos:Repositories,id:string,name:string,description:string,dueAt:string){
  const cohort=await this.activeCohort(actor,id),course=await repos.siza.get(actor.tenantId,'lms',cohort.courseId);
  if(!course||course.state!=='published')throw new HttpError(409,'course_not_published');
  const members=await repos.identity.members(actor.tenantId);
  const active=cohort.members.filter(id=>members.some(m=>m.userId===id&&m.active));if(!active.length)throw new HttpError(409,'empty_cohort');
  const assignmentId=randomUUID();const tasks=[];
  for(const userId of active){
   const task=await repos.siza.create(actor,'task-master',{name,data:{description:description+' (Course: '+course.name+')',assigneeId:userId,dueAt}});
   await this.assignments.insertOne({tenantId:actor.tenantId,id:assignmentId,courseId:course.id,cohortId:cohort.id,taskId:task.id,userId},transactionOptions());tasks.push({taskId:task.id,userId});
  }
  return {id:assignmentId,tasks};
 }
 async assignmentsFor(actor:Principal,id:string){await this.cohort(actor.tenantId,id);return this.assignments.find({tenantId:actor.tenantId,cohortId:{$eq:id}},{projection:{_id:0,tenantId:0}}).limit(500).toArray();}
}
