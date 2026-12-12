import {Types} from 'mongoose';
import {Router} from 'express';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Course} from '../models/course.model.js';
import {Cohort,QuestionBank,Attendance} from '../models/learning-ops.model.js';
import {Learning} from '../models/learning.model.js';
import {workspaceAuthor} from '../middleware/workspace-auth.js';
import {event,pending} from '../../../../src/workspace-events.cjs';
import {lessonIds,grade,learningComplete,publicAssessment} from '../learning-rules.js';
const router=Router();

const objectId=z.string().regex(/^[a-f0-9]{24}$/i);
const uuid=z.string().uuid();
const quiz=z.object({title:z.string().trim().min(1).max(150),maxAttempts:z.number().int().min(1).max(20),passPercent:z.number().int().min(1).max(100),questions:z.array(z.object({prompt:z.string().trim().min(1).max(1000),options:z.array(z.string().trim().min(1).max(500)).min(2).max(8),correct:z.number().int().nonnegative()}).strict().refine(q=>q.correct<q.options.length)).min(1).max(100)}).strict();
const fail=(res,status,message)=>res.status(status).json({message});
const filter=req=>({_id:new Types.ObjectId(objectId.parse(req.params.id)),organizationId:req.workspaceActor.org,deletedAt:{$exists:false}});
const wrap=fn=>async(req,res,next)=>{try{await fn(req,res);}catch(e){if(e instanceof z.ZodError)return fail(res,400,'Invalid learning request');if(e.name==='VersionError'||e.code===11000)return fail(res,409,'Concurrent update; refresh and retry');next(e);}};
async function activeMember(req,id){
 const memberId=uuid.parse(id);
 const endpoint=new URL('http://127.0.0.1:5108/api/workspace/member-check/');
 endpoint.pathname+=encodeURIComponent(memberId);
 const response=await fetch(endpoint,{headers:{authorization:req.get('authorization')},signal:AbortSignal.timeout(3000),redirect:'error'});
 if(!response.ok)return false;const a=await response.json();return a.id===id&&a.organizationId===req.workspaceActor.org;
}
async function enrolled(req,res){
 const course=await Course.findOne({...filter(req),status:'published',students:req.workspaceActor.sub});
 if(!course){fail(res,404,'Published enrollment not found');return null;}
 return course;
}
async function record(req,course){
 const key={organizationId:req.workspaceActor.org,courseId:course._id,learnerId:req.workspaceActor.sub,revision:course.contentRevision};
 try{return await Learning.findOneAndUpdate(key,{$setOnInsert:key},{upsert:true,new:true,setDefaultsOnInsert:true});}catch(e){if(e.code!==11000)throw e;return Learning.findOne(key);}
}
function state(course,row){const total=lessonIds(course).length;return {revision:course.contentRevision,completed:row.completed,bookmarks:row.bookmarks,resume:row.resume??null,total,percent:total?Math.round(row.completed.filter(id=>lessonIds(course).includes(id)).length*100/total):0,assessment:publicAssessment(course.assessment),attempts:row.attempts,certificate:row.certificate??null,eligible:learningComplete(course,row)};}
router.post('/:id/review/approve',workspaceAuthor,wrap(async(req,res)=>{
 if(req.workspaceActor.role!=='admin')return fail(res,403,'Workspace administrator approval required');
 const course=await Course.findOne({...filter(req),reviewStatus:'pending'});
 if(!course||!lessonIds(course).length)return fail(res,409,'Submit a course with published lessons first');
 const updated=await Course.findOneAndUpdate({...filter(req),reviewStatus:'pending',contentRevision:course.contentRevision,__v:course.__v},{$set:{status:'published',reviewStatus:'approved',reviewedBy:req.workspaceActor.sub},$inc:{__v:1},$push:{workspaceEvents:pending(event('lms',req.workspaceActor.org,req.workspaceActor.sub,course._id,'course.published'))}},{new:true});
 if(!updated)return fail(res,409,'Course changed during review');
 res.json(updated);
}));
router.put('/:id/assessment',workspaceAuthor,wrap(async(req,res)=>{
 const assessment=quiz.parse(req.body);
 const course=await Course.findOneAndUpdate(filter(req),{$set:{assessment,status:'draft',reviewStatus:'draft'},$inc:{contentRevision:1,__v:1}},{new:true});
 if(!course)return fail(res,404,'Course not found');
 res.json({assessment:course.assessment,revision:course.contentRevision});
}));
router.post('/:id/integration/assign/:learner',workspaceAuthor,wrap(async(req,res)=>{
 if(req.workspaceActor.role!=='admin')return fail(res,403,'Administrator required');
 const learner=uuid.parse(req.params.learner);if(!await activeMember(req,learner))return fail(res,403,'Active learner required');
 const course=await Course.findOne({...filter(req),status:'published'});if(!course)return fail(res,404,'Published course not found');
 // Never bypass approval or paid-course policy. Replay is naturally idempotent.
 if(!course.students.includes(learner)&&!course.pendingStudents.includes(learner)){
 const result=await Course.updateOne({...filter(req),status:'published',contentRevision:course.contentRevision,students:{$ne:learner},pendingStudents:{$ne:learner}},{$addToSet:{pendingStudents:learner},$inc:{__v:1}});
 if(!result.modifiedCount){const current=await Course.findOne({...filter(req),status:'published',contentRevision:course.contentRevision});if(!current||!current.students.includes(learner)&&!current.pendingStudents.includes(learner))return fail(res,409,'Course changed');}
 }
 res.json({organizationId:req.workspaceActor.org,courseId:course.id,learnerId:learner,revision:course.contentRevision});
}));
router.get('/:id/integration/completion/:learner',workspaceAuthor,wrap(async(req,res)=>{
 if(req.workspaceActor.role!=='admin')return fail(res,403,'Administrator required');
 const learner=uuid.parse(req.params.learner),revision=z.coerce.number().int().positive().parse(req.query.revision);
 const course=await Course.findOne({...filter(req),status:'published',contentRevision:revision,students:{$eq:learner}});if(!course||!await activeMember(req,learner))return fail(res,404,'Active enrollment not found');
 const row=await Learning.findOne({organizationId:req.workspaceActor.org,courseId:course._id,learnerId:{$eq:learner},revision});
 if(!row?.certificate||row.certificate.revokedAt||+new Date(row.certificate.expiresAt)<=Date.now()||!learningComplete(course,row))return fail(res,409,'Verified certificate required');
 res.set('Cache-Control','no-store').json({organizationId:req.workspaceActor.org,courseId:course.id,learnerId:learner,revision,certificateId:row.certificate.id,completedAt:row.certificate.issuedAt});
}));
router.get('/:id/enrollment-requests',workspaceAuthor,wrap(async(req,res)=>{
 const course=await Course.findOne(filter(req));if(!course)return fail(res,404,'Course not found');
 res.json(course.pendingStudents);
}));
router.post('/:id/enrollment-requests/:learner/approve',workspaceAuthor,wrap(async(req,res)=>{
 const learner=uuid.parse(req.params.learner);
 if(!await activeMember(req,learner))return fail(res,403,'Active LMS membership required');
 const course=await Course.findOneAndUpdate({...filter(req),status:'published',pendingStudents:learner,students:{$ne:learner}},{$pull:{pendingStudents:learner},$addToSet:{students:learner},$inc:{enrollments:1,__v:1},$push:{workspaceEvents:pending(event('lms',req.workspaceActor.org,learner,req.params.id,'course.enrolled'))}},{new:true});
 if(!course)return fail(res,409,'Pending enrollment not found');
 res.json({approved:true});
}));
router.get('/:id/learning',wrap(async(req,res)=>{const course=await enrolled(req,res);if(!course)return;res.json(state(course,await record(req,course)));}));
router.patch('/:id/learning',wrap(async(req,res)=>{
 const input=z.object({lessonId:objectId,action:z.enum(['complete','bookmark','unbookmark','resume'])}).strict().parse(req.body);
 const course=await enrolled(req,res);if(!course)return;
 if(!lessonIds(course).includes(input.lessonId))return fail(res,404,'Lesson not found');
 const row=await record(req,course);
 if(input.action==='complete'&&!row.completed.includes(input.lessonId))row.completed.push(input.lessonId);
 if(input.action==='bookmark'&&!row.bookmarks.includes(input.lessonId))row.bookmarks.push(input.lessonId);
 if(input.action==='unbookmark')row.bookmarks.pull(input.lessonId);
 row.resume=input.lessonId;
 await row.save();res.json(state(course,row));
}));
router.post('/:id/learning/attempts',wrap(async(req,res)=>{
 const input=z.object({answers:z.array(z.number().int()).max(100),attemptId:uuid}).strict().parse(req.body);
 const course=await enrolled(req,res);if(!course)return;
 const row=await record(req,course);
 if(!course.assessment)return fail(res,404,'No assessment');
 if(row.attempts.some(a=>a.id===input.attemptId))return res.json(state(course,row));
 if(row.attempts.length>=course.assessment.maxAttempts)return fail(res,409,'Attempt limit reached');
 let result;try{result=grade(course.assessment,input.answers);}catch{return fail(res,400,'Invalid answers');}
 row.attempts.push({id:input.attemptId,...result,at:new Date()});await row.save();res.json(state(course,row));
}));
router.post('/:id/learning/certificate',wrap(async(req,res)=>{
 const course=await enrolled(req,res);if(!course)return;
 const row=await record(req,course);
 if(!learningComplete(course,row))return fail(res,409,'Complete all published lessons and pass the assessment');
 if(row.certificate){if(new Date(row.certificate.expiresAt)<=new Date())return fail(res,409,'Certificate expired; recertification requires a new learning cycle');return res.json(state(course,row));}
 const now=new Date(),id=randomUUID();
 row.certificate={id,courseTitle:course.title,learnerId:req.workspaceActor.sub,issuedAt:now,expiresAt:new Date(+now+course.certificateValidityDays*86400000),revision:course.contentRevision};
 // Atomic with the certificate; the drain only sees a committed learner record.
 const e=pending(event('lms',req.workspaceActor.org,req.workspaceActor.sub,course._id,'learning.completed'));
 const updated=await Learning.findOneAndUpdate({_id:row._id,organizationId:req.workspaceActor.org,__v:row.__v,certificate:null},{$set:{certificate:row.certificate},$inc:{__v:1},$push:{workspaceEvents:e}},{new:true});
 if(!updated)return fail(res,409,'Concurrent update; refresh and retry');
 res.json(state(course,updated));
}));
router.get('/:id/learning/report',workspaceAuthor,wrap(async(req,res)=>{
 const course=await Course.findOne(filter(req));if(!course)return fail(res,404,'Course not found');
 const rows=await Learning.find({organizationId:req.workspaceActor.org,courseId:course._id,revision:course.contentRevision}).select('learnerId completed attempts certificate').limit(1000).lean();
 res.json({enrolled:course.students.length,pending:course.pendingStudents.length,active:rows.length,completed:rows.filter(r=>learningComplete(course,r)).length,certified:rows.filter(r=>r.certificate&&!r.certificate.revokedAt&&new Date(r.certificate.expiresAt)>new Date()).length,limited:rows.length===1000});
}));
router.get('/:id/cohorts',workspaceAuthor,wrap(async(req,res)=>{
 const course=await Course.findOne(filter(req));if(!course)return fail(res,404,'Course not found');
 res.json(await Cohort.find({organizationId:req.workspaceActor.org,courseId:course._id}).limit(100).lean());
}));
router.post('/:id/cohorts',workspaceAuthor,wrap(async(req,res)=>{
 const input=z.object({name:z.string().trim().min(1).max(100),members:z.array(uuid).max(50)}).strict().parse(req.body);
 const course=await Course.findOne(filter(req));if(!course)return fail(res,404,'Course not found');
 const members=[...new Set(input.members)];const valid=await Promise.all(members.map(id=>activeMember(req,id)));if(valid.some(v=>!v))return fail(res,400,'Invalid cohort member');
 const row=await Cohort.create({organizationId:req.workspaceActor.org,courseId:course._id,name:input.name,members});res.status(201).json(row);
}));
router.post('/:id/cohorts/:cohort/assign',workspaceAuthor,wrap(async(req,res)=>{
 const course=await Course.findOne({...filter(req),status:'published'});if(!course)return fail(res,404,'Published course not found');
 const cohort=await Cohort.findOne({_id:objectId.parse(req.params.cohort),organizationId:req.workspaceActor.org,courseId:course._id});if(!cohort)return fail(res,404,'Cohort not found');
 const valid=await Promise.all(cohort.members.map(id=>activeMember(req,id)));const members=cohort.members.filter((_,i)=>valid[i]);
 await Course.updateOne({...filter(req),status:'published'},[{$set:{pendingStudents:{$setUnion:['$pendingStudents',{$setDifference:[members,'$students']}]},__v:{$add:['$__v',1]}}}]);
 res.json({requested:members.length});
}));
router.get('/:id/question-banks',workspaceAuthor,wrap(async(req,res)=>{
 if(!await Course.exists(filter(req)))return fail(res,404,'Course not found');
 res.json(await QuestionBank.find({organizationId:req.workspaceActor.org}).sort({name:1}).limit(100).lean());
}));
router.post('/:id/question-banks',workspaceAuthor,wrap(async(req,res)=>{
 if(!await Course.exists(filter(req)))return fail(res,404,'Course not found');
 const input=z.object({name:z.string().trim().min(1).max(100),assessment:quiz}).strict().parse(req.body);
 res.status(201).json(await QuestionBank.create({organizationId:req.workspaceActor.org,name:input.name,questions:input.assessment.questions}));
}));
router.put('/:id/attendance',workspaceAuthor,wrap(async(req,res)=>{
 const input=z.object({learnerId:uuid,session:z.string().trim().min(1).max(100),present:z.boolean()}).strict().parse(req.body);
 const course=await Course.findOne({...filter(req),students:{$eq:input.learnerId}});if(!course||!await activeMember(req,input.learnerId))return fail(res,404,'Enrolled member not found');
 const key={organizationId:req.workspaceActor.org,courseId:course._id,learnerId:input.learnerId,session:input.session};
 res.json(await Attendance.findOneAndUpdate(key,{$set:{present:input.present,recordedBy:req.workspaceActor.sub}},{upsert:true,new:true}));
}));
router.get('/:id/attendance',workspaceAuthor,wrap(async(req,res)=>{
 if(!await Course.exists(filter(req)))return fail(res,404,'Course not found');
 res.json(await Attendance.find({organizationId:req.workspaceActor.org,courseId:req.params.id}).sort({updatedAt:-1}).limit(200).lean());
}));
router.get('/:id/certificates/:certificate',wrap(async(req,res)=>{
 const id=uuid.parse(req.params.certificate);
 const course=await Course.findOne(filter(req));if(!course)return fail(res,404,'Course not found');
 const query={organizationId:req.workspaceActor.org,courseId:course._id,'certificate.id':id,...(req.workspaceActor.role==='admin'?{}:{learnerId:req.workspaceActor.sub})};
 const row=await Learning.findOne(query).select('certificate');if(!row)return fail(res,404,'Certificate not found');
 res.json({certificate:row.certificate,valid:!row.certificate.revokedAt&&+new Date(row.certificate.expiresAt)>Date.now()});
}));
router.post('/:id/certificates/:certificate/revoke',workspaceAuthor,wrap(async(req,res)=>{
 if(req.workspaceActor.role!=='admin')return fail(res,403,'Administrator required');
 const id=uuid.parse(req.params.certificate),course=await Course.findOne(filter(req));if(!course)return fail(res,404,'Course not found');
 const row=await Learning.findOneAndUpdate({organizationId:req.workspaceActor.org,courseId:course._id,'certificate.id':id,'certificate.revokedAt':{$exists:false}},{$set:{'certificate.revokedAt':new Date(),'certificate.revokedBy':req.workspaceActor.sub},$inc:{__v:1}},{new:true});if(!row)return fail(res,404,'Certificate not found or already revoked');res.json({revoked:true});
}));
export default router;
