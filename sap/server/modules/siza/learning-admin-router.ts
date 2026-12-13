import {Router} from 'express';
import {validName} from '../../../shared/validation.ts';
import {assessmentInput} from '../../../shared/learning.ts';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
export function learningAdminRouter(repos:Repositories){
 const router=Router();router.use(requirePermission('write'));
 const mutate=async<T>(actor:ReturnType<typeof principal>,action:string,target:string,work:()=>Promise<T>)=>repos.transaction(async()=>{const value=await work();await repos.identity.record(actor,'siza.learning.'+action,target);return value;});
 router.get('/cohorts/:course',asyncRoute(async(req,res)=>{if(!validName(req.params.course))throw new HttpError(400,'invalid_id');res.json({items:await repos.learningAdmin.list(principal(res),req.params.course)});}));
 router.post('/cohorts',asyncRoute(async(req,res)=>{const {courseId,name}=req.body??{};if(!validName(courseId)||!validName(name))throw new HttpError(400,'invalid_cohort');const actor=principal(res);res.status(201).json(await mutate(actor,'cohort.create',courseId,()=>repos.learningAdmin.createCohort(actor,repos,courseId,name)));}));
 router.post('/cohorts/:id/member',asyncRoute(async(req,res)=>{const {userId,enabled}=req.body??{};if(!validName(req.params.id)||!validName(userId)||typeof enabled!=='boolean')throw new HttpError(400,'invalid_member');const actor=principal(res);res.json(await mutate(actor,'cohort.member',req.params.id,()=>repos.learningAdmin.setMember(actor,repos,req.params.id,userId,enabled)));}));
 router.post('/cohorts/:id/attendance',asyncRoute(async(req,res)=>{const {session,userId,present}=req.body??{};if(!validName(req.params.id)||!validName(session)||!validName(userId)||typeof present!=='boolean')throw new HttpError(400,'invalid_attendance');const actor=principal(res);res.json(await mutate(actor,'attendance',req.params.id,()=>repos.learningAdmin.mark(actor,req.params.id,session,userId,present)));}));
 router.get('/cohorts/:id/report',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.json(await repos.learningAdmin.report(principal(res),req.params.id));}));
 router.post('/cohorts/:id/assign',asyncRoute(async(req,res)=>{const {name,description,dueAt}=req.body??{};if(!validName(req.params.id)||!validName(name)||typeof description!=='string'||!description.trim()||description.length>1000||typeof dueAt!=='string'||!Number.isFinite(Date.parse(dueAt))||Date.parse(dueAt)<=Date.now())throw new HttpError(400,'invalid_assignment');const actor=principal(res);res.status(201).json(await mutate(actor,'assignment',req.params.id,()=>repos.learningAdmin.assign(actor,repos,req.params.id,name,description,new Date(dueAt).toISOString())));}));
 router.get('/cohorts/:id/assignments',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.json({items:await repos.learningAdmin.assignmentsFor(principal(res),req.params.id)});}));
 router.get('/bank',asyncRoute(async(_req,res)=>res.json({items:await repos.learningAdmin.listBank(principal(res))})));
 router.post('/bank',asyncRoute(async(req,res)=>{const {name,question}=req.body??{};const input=assessmentInput({questions:[question],passPercent:100});if(!validName(name)||!input)throw new HttpError(400,'invalid_question');const actor=principal(res);res.status(201).json(await mutate(actor,'bank.create',name,()=>repos.learningAdmin.addQuestion(actor,name,input.questions[0])));}));
 router.post('/courses/:id/bank-assessment',asyncRoute(async(req,res)=>{const {ids,passPercent}=req.body??{};if(!validName(req.params.id)||!Array.isArray(ids)||ids.length<1||ids.length>30||!ids.every(validName)||new Set(ids).size!==ids.length||!Number.isInteger(passPercent)||passPercent<1||passPercent>100)throw new HttpError(400,'invalid_assessment');const actor=principal(res);res.json(await mutate(actor,'bank.configure',req.params.id,()=>repos.learningAdmin.configure(actor,repos,req.params.id,ids,passPercent)));}));
 return router;
}
