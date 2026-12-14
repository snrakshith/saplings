import {LearningMedia} from './lms/media.ts';
import { grade,learningComplete } from './lms/learning-rules.js';
import { randomUUID } from 'node:crypto';
import type { Collection, Db } from 'mongodb';
import type { Principal } from '../../../shared/identity.ts';
import {courseSections} from '../../../shared/learning.ts';
import type { AssessmentInput } from '../../../shared/learning.ts';
import type { SizaRecord } from '../../../shared/siza.ts';
import { transactionOptions } from '../../db/transaction.ts';
import { HttpError } from '../../app/errors.ts';

type Course = SizaRecord & { tenantId: string; interactions?: number };
interface Enrollment { tenantId: string; courseId: string; userId: string; completed: number[]; at: string; approved?: boolean;bookmarks?:string[];resume?:string|null; cycle?:number }
interface Assessment extends AssessmentInput { tenantId: string; courseId: string }
interface Attempt { id: string; tenantId: string; courseId: string; userId: string; score: number; passed: boolean; at: string;epoch?:number;cycle?:number }
interface Certificate { id: string; tenantId: string; courseId: string; userId: string; courseName: string; courseRevision?:number; at: string; revoked?: boolean;expiresAt?:string }
export class LearningRepository {
  readonly media:LearningMedia;
  readonly courses: Collection<Course>;
  readonly enrollments: Collection<Enrollment>;
  readonly assessments: Collection<Assessment>;
  readonly attempts: Collection<Attempt>;
  readonly certificates: Collection<Certificate>;
  readonly certificateHistory: Collection<Certificate>;
  constructor(db: Db) {
    this.media=new LearningMedia(db);
    this.courses = db.collection<Course>('sap_siza_records');
    this.enrollments = db.collection<Enrollment>('sap_siza_learning');
    this.assessments = db.collection<Assessment>('sap_siza_assessments');
    this.attempts = db.collection<Attempt>('sap_siza_attempts');
    this.certificates = db.collection<Certificate>('sap_siza_certificates');
    this.certificateHistory = db.collection<Certificate>('sap_siza_certificate_history');
  }
  async initialize() {
    await Promise.all([
      this.media.initialize(),
      this.certificateHistory.createIndex({tenantId:1,id:1},{unique:true}),
      this.certificateHistory.createIndex({tenantId:1,courseId:1,userId:1,at:-1}),
      this.assessments.createIndex({ tenantId: 1, courseId: 1 }, { unique: true }),
      this.attempts.createIndex({ tenantId: 1, courseId: 1, userId: 1, at: -1 }),
      this.certificates.createIndex({ tenantId: 1, courseId: 1, userId: 1 }, { unique: true }),
      this.certificates.createIndex({ tenantId: 1, id: 1 }, { unique: true }),
    ]);
  }
  async course(actor: Principal, courseId: string, state: 'draft' | 'published') {
    const row = await this.courses.findOneAndUpdate({ tenantId: actor.tenantId, feature: 'lms', id: courseId, state }, { $inc: { interactions: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
    if (!row) throw new HttpError(404, 'course_not_found');
    return row;
  }
  async setAssessment(actor: Principal, courseId: string, input: AssessmentInput) {
    await this.course(actor, courseId, 'draft');
    const filter = { tenantId: actor.tenantId, courseId };
    await this.assessments.replaceOne(filter, { ...filter, ...input }, { ...transactionOptions(), upsert: true });
    return { configured: true };
  }
  async curriculum(actor:Principal,courseId:string){const row=await this.courses.findOne({tenantId:actor.tenantId,feature:'lms',id:courseId,state:'published'},transactionOptions());if(!row)throw new HttpError(404,'course_not_found');const record=await this.enrollments.findOne({tenantId:actor.tenantId,courseId,userId:actor.userId},transactionOptions());return {revision:row.revision,sections:courseSections(row.data).map((s,i)=>({...s,index:i,completed:record?.completed.includes(i)??false}))};}
  async journey(actor:Principal,courseId:string){
    const course=await this.courses.findOne({tenantId:actor.tenantId,feature:'lms',id:courseId,state:'published'},transactionOptions());
    if(!course)throw new HttpError(404,'course_not_found');
    const filter={tenantId:actor.tenantId,courseId,userId:actor.userId};
    const [enrollment,assessment,certificate]=await Promise.all([
      this.enrollments.findOne(filter,transactionOptions()),
      this.assessments.findOne({tenantId:actor.tenantId,courseId},transactionOptions()),
      this.certificates.findOne(filter,transactionOptions())
    ]);
    const epoch=typeof course.data.assessmentEpoch==='number'?course.data.assessmentEpoch:0,cycle=enrollment?.cycle??0;
    const attempts=await this.attempts.find({...filter,$and:[epoch?{epoch}:{$or:[{epoch:0},{epoch:{$exists:false}}]},cycle?{cycle}:{$or:[{cycle:0},{cycle:{$exists:false}}]}]},transactionOptions()).sort({at:-1,id:1}).limit(10).toArray();
    const approved=!!enrollment&&(course.data.enrollmentApproval!==true||enrollment.approved===true);
    const sections=courseSections(course.data).map((section,index)=>({...section,index,completed:enrollment?.completed.includes(index)??false}));
    return {revision:course.revision,enrolled:!!enrollment,approved,bookmarks:approved?enrollment?.bookmarks??[]:[],resume:approved?enrollment?.resume??null:null,sections:approved?sections:sections.map(x=>({...x,completed:false})),assessment:assessment?{questions:approved?assessment.questions.map(({prompt,choices})=>({prompt,choices})):[],passPercent:assessment.passPercent,maxAttempts:assessment.maxAttempts??10}:null,attempts:attempts.map(({id,score,passed,at})=>({id,score,passed,at})),certificate:certificate?{id:certificate.id,courseName:certificate.courseName,issuedAt:certificate.at,expiresAt:certificate.expiresAt??new Date(Date.parse(certificate.at)+365*86400000).toISOString(),revoked:certificate.revoked===true}:null};
  }
  async saveNavigation(actor:Principal,courseId:string,revision:number,sectionId:string,action:'bookmark'|'unbookmark'|'resume'){
    const course=await this.course(actor,courseId,'published');
    if(course.revision!==revision||!courseSections(course.data).some(s=>s.id===sectionId))throw new HttpError(409,'course_section_conflict');
    const filter={tenantId:actor.tenantId,courseId,userId:actor.userId};
    const enrollment=await this.enrollments.findOne(filter,transactionOptions());
    if(!enrollment||(course.data.enrollmentApproval===true&&!enrollment.approved))throw new HttpError(403,'enrollment_approval_required');
    if(action==='resume')await this.enrollments.updateOne(filter,{$set:{resume:sectionId}},transactionOptions());
    else if(action==='bookmark')await this.enrollments.updateOne(filter,{$addToSet:{bookmarks:sectionId}},transactionOptions());
    else await this.enrollments.updateOne(filter,{$pull:{bookmarks:sectionId}},transactionOptions());
    const row=await this.enrollments.findOne(filter,transactionOptions());return {bookmarks:row?.bookmarks??[],resume:row?.resume??null};
  }
  async certificateStatus(actor:Principal,courseId:string,id:string){
    const filter={tenantId:actor.tenantId,courseId:{$eq:courseId},id:{$eq:id},...(['owner','admin'].includes(actor.role)?{}:{userId:actor.userId})};
    const row=await this.certificates.findOne(filter,transactionOptions())??await this.certificateHistory.findOne(filter,transactionOptions());
    if(!row)throw new HttpError(404,'certificate_not_found');
    const expiresAt=row.expiresAt??new Date(Date.parse(row.at)+365*86400000).toISOString();
    return {id:row.id,courseName:row.courseName,issuedAt:row.at,expiresAt,revision:row.courseRevision,revoked:row.revoked===true,valid:!row.revoked&&Date.parse(expiresAt)>Date.now()};
  }
  async assessment(actor: Principal, courseId: string) {
    if (!(await this.courses.findOne({ tenantId: actor.tenantId, feature: 'lms', id: courseId, state: 'published' }, transactionOptions()))) throw new HttpError(404, 'course_not_found');
    const row = await this.assessments.findOne({ tenantId: actor.tenantId, courseId }, transactionOptions());
    if (!row) return { questions: [], passPercent: 0 };
    return { questions: row.questions.map(({ prompt, choices }) => ({ prompt, choices })), passPercent: row.passPercent,maxAttempts:row.maxAttempts??10 };
  }
  async enroll(actor: Principal, courseId: string) {
    const course = await this.course(actor, courseId, 'published');
    const filter = { tenantId: actor.tenantId, courseId, userId: actor.userId };
    await this.enrollments.updateOne(filter, { $setOnInsert: { ...filter, completed: [], approved: course.data.enrollmentApproval !== true, at: new Date().toISOString() } }, { ...transactionOptions(), upsert: true });
    const row = await this.enrollments.findOne(filter, transactionOptions());
    return { approved: row?.approved === true };
  }
  async pendingEnrollments(actor:Principal,courseId:string){if(actor.role==='viewer')throw new HttpError(403,'forbidden');if(!await this.courses.findOne({tenantId:actor.tenantId,feature:'lms',id:courseId,state:'published'},transactionOptions()))throw new HttpError(404,'course_not_found');return (await this.enrollments.find({tenantId:actor.tenantId,courseId,approved:{$ne:true}},{projection:{_id:0,tenantId:0}}).sort({at:1,userId:1}).limit(200).toArray());}
  async approve(actor: Principal, courseId: string, userId: string) {
    await this.course(actor, courseId, 'published');
    const filter = { tenantId: actor.tenantId, courseId: String(courseId), userId: String(userId) };
    await this.enrollments.updateOne({ tenantId: { $eq: filter.tenantId }, courseId: { $eq: filter.courseId }, userId: { $eq: filter.userId } }, { $set: { approved: true }, $setOnInsert: { ...filter, completed: [], at: new Date().toISOString() } }, { ...transactionOptions(), upsert: true });
    return { approved: true };
  }
  async attempt(actor: Principal, courseId: string, answers: number[]) {
    const course = await this.course(actor, courseId, 'published');
    const filter = { tenantId: actor.tenantId, courseId, userId: actor.userId };
    const enrollment = await this.enrollments.findOne(filter, transactionOptions());
    if (!enrollment || (course.data.enrollmentApproval === true && enrollment.approved !== true) || !learningComplete({chapters:[{sections:courseSections(course.data).map((_,i)=>({_id:String(i),status:'published'}))}]},{completed:enrollment.completed.map(String),attempts:[]})) throw new HttpError(409, 'lessons_incomplete');
    const assessment = await this.assessments.findOne({ tenantId: actor.tenantId, courseId }, transactionOptions());
    if (!assessment || assessment.questions.length !== answers.length || answers.some((x,i) => x >= assessment.questions[i].choices.length)) throw new HttpError(400, 'invalid_assessment');
    const epoch=typeof course.data.assessmentEpoch==='number'?course.data.assessmentEpoch:0;
    const cycle=enrollment.cycle??0;
    const current={...filter,$and:[epoch?{epoch}:{$or:[{epoch:0},{epoch:{$exists:false}}]},cycle?{cycle}:{$or:[{cycle:0},{cycle:{$exists:false}}]}]};
    if (await this.attempts.countDocuments(current, transactionOptions()) >= (assessment.maxAttempts??10)) throw new HttpError(409, 'attempt_limit');
    let result: ReturnType<typeof grade>;
    try { result = grade({ passPercent: assessment.passPercent, questions: assessment.questions.map(q => ({ options: q.choices, correct: q.correct })) }, answers); }
    catch { throw new HttpError(400, 'invalid_assessment'); }
    const { score, passed } = result;
    const item = { ...filter, epoch,cycle,id: randomUUID(), score, passed, at: new Date().toISOString() };
    await this.attempts.insertOne(item, transactionOptions());
    return { id: item.id, score, passed };
  }
  async certificate(actor: Principal, courseId: string) {
    const course = await this.course(actor, courseId, 'published');
    const filter = { tenantId: actor.tenantId, courseId, userId: actor.userId };
    const enrollment = await this.enrollments.findOne(filter, transactionOptions());
    if (!enrollment || (course.data.enrollmentApproval === true && enrollment.approved !== true) || !learningComplete({chapters:[{sections:courseSections(course.data).map((_,i)=>({_id:String(i),status:'published'}))}]},{completed:enrollment.completed.map(String),attempts:[]})) throw new HttpError(409, 'lessons_incomplete');
    const cycle=enrollment.cycle??0,epoch=typeof course.data.assessmentEpoch==='number'?course.data.assessmentEpoch:0;
    if (await this.assessments.findOne({ tenantId: actor.tenantId, courseId }, transactionOptions()) && !(await this.attempts.findOne({ ...filter, passed: true,$and:[epoch?{epoch}:{$or:[{epoch:0},{epoch:{$exists:false}}]},cycle?{cycle}:{$or:[{cycle:0},{cycle:{$exists:false}}]}] }, transactionOptions()))) throw new HttpError(409, 'assessment_required');
    const row = await this.certificates.findOneAndUpdate(filter, { $setOnInsert: { ...filter, id: randomUUID(), courseName: course.name, courseRevision:course.revision, at: new Date().toISOString(),expiresAt:new Date(Date.now()+Number(course.data.certificateValidityDays??365)*86400000).toISOString() } }, { ...transactionOptions(), upsert: true, returnDocument: 'after' });
    if (!row || row.revoked) throw new HttpError(409, 'certificate_revoked');
    const expiresAt=row.expiresAt??new Date(Date.parse(row.at)+365*86400000).toISOString();
    if(Date.parse(expiresAt)<=Date.now())throw new HttpError(409,'certificate_expired');
    return { id: row.id, courseName: row.courseName, issuedAt: row.at,expiresAt };
  }
  /** Expired certificates require a fresh learning cycle. Revocation is not bypassed. */
  async restartCertification(actor:Principal,courseId:string,certificateId:string){
    if(!transactionOptions().session)throw new HttpError(409,'certification_transaction_required');
    await this.course(actor,courseId,'published');
    const filter={tenantId:actor.tenantId,courseId,userId:actor.userId};
    const old=await this.certificates.findOne({...filter,id:{$eq:certificateId}},transactionOptions());
    const enrollment=await this.enrollments.findOne(filter,transactionOptions());
    if(!old||!enrollment)throw new HttpError(404,'certificate_not_found');
    if(old.revoked||Date.parse(old.expiresAt??new Date(Date.parse(old.at)+365*86400000).toISOString())>Date.now())throw new HttpError(409,'recertification_not_available');
    if((enrollment.cycle??0)>=100)throw new HttpError(409,'recertification_limit');
    await this.certificateHistory.insertOne(old,transactionOptions());
    if(!(await this.certificates.deleteOne({...filter,id:old.id},transactionOptions())).deletedCount)throw new HttpError(409,'certificate_conflict');
    await this.enrollments.updateOne(filter,{$set:{completed:[],bookmarks:[],resume:null,cycle:(enrollment.cycle??0)+1}},transactionOptions());
    return {cycle:(enrollment.cycle??0)+1,previousCertificateId:old.id};
  }
  async report(actor: Principal, courseId: string) {
    const filter = { tenantId: actor.tenantId, courseId };
    const [learners, attempts, certificates] = await Promise.all([
      this.enrollments.find(filter, { projection: { _id: 0, tenantId: 0 } }).limit(200).toArray(),
      this.attempts.find(filter, { projection: { _id: 0, tenantId: 0 } }).limit(200).toArray(),
      this.certificates.find(filter, { projection: { _id: 0, tenantId: 0 } }).limit(200).toArray(),
    ]);
    return { learners, attempts, certificates };
  }
  async revoke(actor: Principal, courseId: string, id: string) {
    const result = await this.certificates.updateOne({ tenantId: actor.tenantId, courseId, id }, { $set: { revoked: true } }, transactionOptions());
    if (!result.matchedCount) throw new HttpError(404, 'certificate_not_found');
    return { revoked: true };
  }
}
