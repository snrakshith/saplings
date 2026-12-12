import {Types} from 'mongoose';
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
 const form=await Form.findOne({_id:new Types.ObjectId(input.formId),'settings.isPublished':true,archived:{$ne:true}});if(!form?.publication)return res.status(404).json({error:'not_found'});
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
// Explicit administrator-mediated intake. Only selected fields are projected;
 // the immutable publication must match the actual submitted version.
router.get('/integration/:id',requireForms('read'),async(req,res)=>{
 try{
 const a=res.locals.workspaceActor;if(a.role!=='admin')return res.status(403).json({error:'admin_required'});
 const input=z.object({kind:z.enum(['lead','ticket']),nameQuestion:z.string().max(100),bodyQuestion:z.string().max(100).optional()}).strict().parse(req.query);
 const response=await Response.findOne({_id:new Types.ObjectId(req.params.id),organizationId:a.org}).lean();if(!response)return res.status(404).json({error:'not_found'});
 const form=await Form.findOne({_id:response.formId,organizationId:a.org,archived:{$ne:true}}).select('+publicationHistory');const snapshot=form?.publication?.version===response.version?form.publication:form?.publicationHistory?.find(s=>s.version===response.version);if(!snapshot)return res.status(409).json({error:'publication_history_unavailable'});
 const draft=draftSchema.parse(snapshot.draft),answers=new Map(response.answers.map(x=>[x.questionId,x.value]));
 const name=z.string().trim().min(1).max(256).parse(answers.get(input.nameQuestion));
 if(input.kind==='lead'){
  if(!draft.settings.consentQuestionId||answers.get(draft.settings.consentQuestionId)!=='Yes'||!draft.settings.collectEmail||!response.userEmail)return res.status(409).json({error:'explicit_consent_required'});
  return res.set('Cache-Control','no-store').json({id:String(response._id),organizationId:a.org,formId:response.formId,name,email:response.userEmail,consent:true,version:response.version});
 }
 const body=z.string().trim().min(1).max(12000).parse(answers.get(input.bodyQuestion??''));
 res.set('Cache-Control','no-store').json({id:String(response._id),organizationId:a.org,formId:response.formId,name,body,version:response.version});
 }catch{return res.status(400).json({error:'invalid_source_mapping'});}
});
// Dedicated export grant; stable question IDs preserve historical response columns.
router.get('/export/:formId',requireForms('read'),async(req,res)=>{
 try{
 const actor=res.locals.workspaceActor;
 if(actor.role!=='admin'&&!['read','write'].includes(actor.grants?.export))return res.status(403).json({error:'export_denied'});
 if(!await ownsForm(req.params.formId,res.locals.organizationId))return res.status(404).json({error:'not_found'});
 const rows=await Response.find({formId:req.params.formId,organizationId:res.locals.organizationId}).sort({submittedAt:1,_id:1}).limit(1001).lean();
 if(rows.length>1000)return res.status(409).json({error:'export_limit'});
 const safe=(v:unknown)=>{let s=typeof v==='string'?v:JSON.stringify(v??'');if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const lines=['response_id,version,submitted_at,email,question_id,value'];
 for(const row of rows)for(const answer of row.answers)lines.push([String(row._id),row.version,row.submittedAt.toISOString(),row.userEmail??'',answer.questionId,answer.value].map(safe).join(','));
 res.set('Cache-Control','no-store').type('text/csv').attachment('responses.csv').send(lines.join('\r\n'));
 }catch{return res.status(503).json({error:'export_unavailable'});}
});
// Get responses for a specific form
router.get('/form/:formId', requireForms('read'), async (req, res) => {
  try {
    if(!await ownsForm(req.params.formId,res.locals.organizationId))return res.status(404).json({error:'Form not found'});
    const q=z.object({version:z.coerce.number().int().positive().optional(),limit:z.coerce.number().int().min(1).max(100).default(100),offset:z.coerce.number().int().min(0).max(10000).default(0)}).strict().safeParse(req.query);if(!q.success)return res.status(400).json({error:'invalid_filters'});
    const responses = await Response.find({ formId: req.params.formId,organizationId:res.locals.organizationId,...(q.data.version?{version:q.data.version}:{}) }).sort({ submittedAt: -1,_id:-1 }).skip(q.data.offset).limit(q.data.limit).lean();
    const form=await Form.findOne({_id:req.params.formId,organizationId:res.locals.organizationId,archived:{$ne:true}}).select('+publicationHistory');
    if(!form)return res.status(404).json({error:'not_found'});
    const snapshots=[...(form.publicationHistory??[]),...(form.publication?[form.publication]:[])];
    const versions=new Set(responses.map(row=>row.version));
    const labels=new Map<number,Record<string,string>>();
    for(const snapshot of snapshots){if(!versions.has(snapshot.version))continue;const parsed=draftSchema.safeParse(snapshot.draft);if(parsed.success)labels.set(snapshot.version,Object.fromEntries(parsed.data.questions.map(q=>[q.id,q.title])));}
    res.set('Cache-Control','no-store').json(responses.map(row=>({...row,questionLabels:labels.get(row.version)??{}})));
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
