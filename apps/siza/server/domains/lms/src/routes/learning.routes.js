import {Router} from 'express';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Course} from '../models/course.model.js';
import {Learning} from '../models/learning.model.js';
import {workspaceAuthor} from '../middleware/workspace-auth.js';
import {event,pending} from '../../../../src/workspace-events.cjs';
import {lessonIds,grade,learningComplete,publicAssessment} from '../learning-rules.js';
const router=Router();

const objectId=z.string().regex(/^[a-f0-9]{24}$/i);
const uuid=z.string().uuid();
const quiz=z.object({title:z.string().trim().min(1).max(150),maxAttempts:z.number().int().min(1).max(20),passPercent:z.number().int().min(1).max(100),questions:z.array(z.object({prompt:z.string().trim().min(1).max(1000),options:z.array(z.string().trim().min(1).max(500)).min(2).max(8),correct:z.number().int().nonnegative()}).strict().refine(q=>q.correct<q.options.length)).min(1).max(100)}).strict();
const fail=(res,status,message)=>res.status(status).json({message});
const filter=req=>({_id:objectId.parse(req.params.id),organizationId:req.workspaceActor.org,deletedAt:{$exists:false}});
const wrap=fn=>async(req,res,next)=>{try{await fn(req,res);}catch(e){if(e instanceof z.ZodError)return fail(res,400,'Invalid learning request');if(e.name==='VersionError'||e.code===11000)return fail(res,409,'Concurrent update; refresh and retry');next(e);}};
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
router.get('/:id/enrollment-requests',workspaceAuthor,wrap(async(req,res)=>{
 const course=await Course.findOne(filter(req));if(!course)return fail(res,404,'Course not found');
 res.json(course.pendingStudents);
}));
router.post('/:id/enrollment-requests/:learner/approve',workspaceAuthor,wrap(async(req,res)=>{
 const learner=uuid.parse(req.params.learner);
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
 res.json({enrolled:course.students.length,pending:course.pendingStudents.length,active:rows.length,completed:rows.filter(r=>learningComplete(course,r)).length,certified:rows.filter(r=>r.certificate&&new Date(r.certificate.expiresAt)>new Date()).length,limited:rows.length===1000});
}));
export default router;
