import rateLimit from 'express-rate-limit';
import express from 'express';
import Form from '../models/Form';
import {event,pending} from '../../../../src/workspace-events.cjs';
import {resolveWorkspaceActor} from '../../../../src/workspace-identity.cjs';
import {requireForms} from '../workspace-auth';
import {draftSchema,available} from '../form-rules';
const router=express.Router();
router.use(rateLimit({windowMs:60000,limit:300,standardHeaders:'draft-7',legacyHeaders:false}));
const scope=(res:any,id?:string)=>({organizationId:res.locals.organizationId,archived:{$ne:true},...(id?{_id:id}:{})});
const parse=(body:unknown)=>draftSchema.parse(body);
router.get('/',requireForms('read'),async(_req,res)=>{try{res.json(await Form.find(scope(res)).sort({createdAt:-1}).limit(100));}catch{res.status(500).json({error:'forms_unavailable'});}});
router.get('/public/:id',async(req,res)=>{
 try{const form=await Form.findOne({_id:req.params.id,'settings.isPublished':true,archived:{$ne:true}});if(!form?.publication)return res.status(404).json({error:'not_found'});const draft=parse(form.publication.draft);if(!available(draft.settings))return res.status(404).json({error:'not_found'});
 if(draft.settings.accessMode==='private'){const actor=await resolveWorkspaceActor(req.get('authorization'),'forms','read');if(actor.org!==form.organizationId)return res.status(404).json({error:'not_found'});}
 res.set('Cache-Control','no-store').json({_id:form.id,...draft,version:form.publication.version,settings:{...draft.settings,isPublished:true}});
 }catch{return res.status(404).json({error:'not_found'});}
});
router.get('/references/:id',requireForms('read'),async(req,res)=>{try{const form=await Form.findOne({...scope(res,req.params.id),'settings.isPublished':true});if(!form?.publication||!available(parse(form.publication.draft).settings))return res.status(404).json({error:'not_found'});res.json({id:form.id,organizationId:form.organizationId});}catch{res.status(404).json({error:'not_found'});}});
router.get('/:id',requireForms('read'),async(req,res)=>{try{const form=await Form.findOne(scope(res,req.params.id));if(!form)return res.status(404).json({error:'not_found'});res.json(form);}catch{res.status(404).json({error:'not_found'});}});
router.post('/',requireForms('write'),async(req,res)=>{try{const draft=parse({...req.body,questions:req.body.questions??[],settings:req.body.settings??{}});const row=await Form.create({...draft,organizationId:res.locals.organizationId,ownerId:res.locals.actorId,settings:{...draft.settings,isPublished:false}});res.status(201).json(row);}catch{res.status(400).json({error:'invalid_form'});}});
router.put('/:id',requireForms('write'),async(req,res)=>{try{const old=await Form.findOne(scope(res,req.params.id));if(!old)return res.status(404).json({error:'not_found'});const draft=parse({...old.toObject(),...req.body,settings:{...old.toObject().settings,...req.body.settings}});const row=await Form.findOneAndUpdate({...scope(res,req.params.id),revision:old.revision},{$set:{...draft,settings:{...draft.settings,isPublished:old.settings.isPublished}},$inc:{revision:1}},{new:true,runValidators:true});if(!row)return res.status(409).json({error:'form_changed'});res.json(row);}catch{res.status(400).json({error:'invalid_form'});}});
router.patch('/:id/publish',requireForms('write'),async(req,res)=>{try{if(typeof req.body.isPublished!=='boolean')return res.status(400).json({error:'invalid_status'});const old=await Form.findOne(scope(res,req.params.id));if(!old)return res.status(404).json({error:'not_found'});const draft=parse(old.toObject());if(req.body.isPublished&&!draft.questions.length)return res.status(400).json({error:'questions_required'});const row=await Form.findOneAndUpdate({...scope(res,req.params.id),revision:old.revision},{$set:{'settings.isPublished':req.body.isPublished,...(req.body.isPublished?{publication:{version:old.revision,draft}}:{})},$inc:{revision:1},...(req.body.isPublished?{$push:{workspaceEvents:pending(event('forms',old.organizationId,res.locals.actorId,old.id,'form.published'))}}:{})},{new:true});if(!row)return res.status(409).json({error:'form_changed'});res.json(row);}catch{res.status(400).json({error:'invalid_publication'});}});
router.delete('/:id',requireForms('write'),async(req,res)=>{try{const row=await Form.findOneAndUpdate(scope(res,req.params.id),{$set:{archived:true,'settings.isPublished':false},$inc:{revision:1}});if(!row)return res.status(404).json({error:'not_found'});res.json({message:'Archived'});}catch{res.status(500).json({error:'archive_failed'});}});
export default router;
