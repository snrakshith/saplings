import {createHash} from 'node:crypto';
import {z} from 'zod';
import {draftSchema,available,validateAnswers} from '../form-rules';
import {resolveWorkspaceActor} from '../../../../src/workspace-identity.cjs';
import rateLimit from 'express-rate-limit';
import express from 'express';
import Response, { IResponse } from '../models/Response';
import Form from '../models/Form';
import {event,pending} from '../../../../src/workspace-events.cjs';
import {requireForms,ownsForm} from '../workspace-auth';

const router = express.Router();
router.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));


router.post('/',async(req,res)=>{
 try{
 const input=z.object({formId:z.string().regex(/^[a-f0-9]{24}$/i),version:z.number().int().positive(),requestId:z.string().uuid(),answers:z.unknown(),userEmail:z.string().email().max(254).optional()}).strict().parse(req.body);
 const form=await Form.findOne({_id:input.formId,'settings.isPublished':true,archived:{$ne:true}});if(!form?.publication)return res.status(404).json({error:'not_found'});
 const draft=draftSchema.parse(form.publication.draft);
 if(!available(draft.settings)||form.publication.version!==input.version)return res.status(409).json({error:'publication_changed'});
 let actorId:string|undefined;
 if(draft.settings.accessMode==='private'){const actor=await resolveWorkspaceActor(req.get('authorization'),'forms','read');if(actor.org!==form.organizationId)return res.status(403).json({error:'forbidden'});actorId=actor.sub;}
 if(draft.settings.collectEmail&&!input.userEmail)return res.status(400).json({error:'email_required'});
 const answers=validateAnswers(draft,input.answers),fingerprint=createHash('sha256').update(JSON.stringify([input.version,answers,input.userEmail??null,actorId??null])).digest('hex');
 const key={organizationId:form.organizationId,formId:input.formId,requestId:input.requestId};
 const project=(row:any)=>({_id:row.id,formId:row.formId,version:row.version,submittedAt:row.submittedAt});
 try{const row=await Response.create({...key,version:input.version,fingerprint,answers,...(!draft.settings.allowMultipleResponses?{respondentKey:actorId}:{}),userEmail:draft.settings.collectEmail?input.userEmail:undefined,workspaceEvents:[pending(event('forms',form.organizationId,form.ownerId,form.id,'response.submitted'))]});return res.status(201).json(project(row));}
 catch(e){if((e as {code?:number}).code!==11000)throw e;const row=await Response.findOne(key).select('+fingerprint');if(row?.fingerprint===fingerprint)return res.json(project(row));return res.status(409).json({error:'duplicate_response'});}
 }catch{return res.status(400).json({error:'invalid_response'});}
});
// Get responses for a specific form
router.get('/form/:formId', requireForms('read'), async (req, res) => {
  try {
    if(!await ownsForm(req.params.formId,res.locals.organizationId))return res.status(404).json({error:'Form not found'});
    const responses = await Response.find({ formId: req.params.formId,organizationId:res.locals.organizationId }).sort({ submittedAt: -1 }).limit(100);
    res.json(responses);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch responses' });
  }
});

// Get a specific response
router.get('/:id', requireForms('read'), async (req, res) => {
  try {
    const response = await Response.findOne({_id:req.params.id,organizationId:res.locals.organizationId});
    if (!response || !await ownsForm(response.formId,res.locals.organizationId)) {
      return res.status(404).json({ error: 'Response not found' });
    }
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch response' });
  }
});

// Get response statistics for a form
router.get('/stats/:formId', requireForms('read'), async (req, res) => {
  try {
    if(!await ownsForm(req.params.formId,res.locals.organizationId))return res.status(404).json({error:'Form not found'});
    const totalResponses = await Response.countDocuments({ formId: req.params.formId,organizationId:res.locals.organizationId });
    const uniqueEmails = await Response.distinct('userEmail', { formId: req.params.formId,organizationId:res.locals.organizationId });
    
    res.json({
      totalResponses,
      uniqueResponses: uniqueEmails.length
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch response statistics' });
  }
});

export default router;
