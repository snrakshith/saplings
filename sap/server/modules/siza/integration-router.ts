import {Router} from 'express';
import {jsonObject,validName} from '../../../shared/validation.ts';
import type {JsonObject} from '../../../shared/contracts.ts';
import {principal} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
const longText=(v:unknown):v is string=>typeof v==='string'&&!!v.trim()&&v.length<=12000;
const index=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<200;
export function integrationRouter(repos:Repositories){
 const router=Router();
 router.use((_req,res,next)=>{if(!['owner','admin'].includes(principal(res).role))return next(new HttpError(403,'forbidden'));next();});
 router.get('/receipts',asyncRoute(async(_req,res)=>res.json({items:await repos.integrations.list(principal(res))})));
 router.get('/campaign-attribution/:id',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_campaign');res.set('Cache-Control','no-store').json(await repos.transaction(()=>repos.integrations.campaignAttribution(principal(res),repos,req.params.id)));}));
 router.get('/payroll-preview',asyncRoute(async(req,res)=>{const start=Date.parse(String(req.query.start)),end=Date.parse(String(req.query.end));if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>32*86400000)throw new HttpError(400,'invalid_pay_period');res.json(await repos.integrations.payrollPreview(principal(res),repos,start,end));}));
 router.post('/:kind',asyncRoute(async(req,res)=>{
  const kind=req.params.kind,b=req.body;
  if(!jsonObject(b))throw new HttpError(400,'invalid_integration');
  let input:JsonObject;
  if(kind==='form-lead'&&validName(b.formId)&&validName(b.responseId)&&index(b.nameIndex)&&index(b.emailIndex)&&index(b.consentIndex))input={formId:b.formId,responseId:b.responseId,nameIndex:b.nameIndex,emailIndex:b.emailIndex,consentIndex:b.consentIndex};
  else if(kind==='form-ticket'&&validName(b.formId)&&validName(b.responseId)&&validName(b.customerId)&&index(b.nameIndex)&&index(b.descriptionIndex)&&['low','normal','high','urgent'].includes(String(b.priority)))input={formId:b.formId,responseId:b.responseId,customerId:b.customerId,nameIndex:b.nameIndex,descriptionIndex:b.descriptionIndex,priority:b.priority};
  else if(kind==='cms-knowledge'&&validName(b.documentId)&&typeof b.revision==='number'&&Number.isSafeInteger(b.revision)&&b.revision>0&&(b.categoryId===undefined||validName(b.categoryId)))input={documentId:b.documentId,revision:b.revision,...(b.categoryId?{categoryId:b.categoryId}:{})};
  else if(kind==='crm-discovery'&&validName(b.opportunityId)&&longText(b.requirements)&&longText(b.stakeholders)&&longText(b.qualification))input={opportunityId:b.opportunityId,requirements:b.requirements,stakeholders:b.stakeholders,qualification:b.qualification};
  else if(kind==='hr-member-link'&&validName(b.employeeId)&&validName(b.userId))input={employeeId:b.employeeId,userId:b.userId};
  else if(kind==='hr-training'&&validName(b.employeeId)&&validName(b.courseId)&&typeof b.revision==='number'&&Number.isSafeInteger(b.revision)&&b.revision>0)input={employeeId:b.employeeId,courseId:b.courseId,revision:b.revision};
  else if(kind==='hr-training-sync'&&validName(b.assignmentId))input={assignmentId:b.assignmentId};
  else if(kind==='crm-customer'&&validName(b.opportunityId))input={opportunityId:b.opportunityId};
  else throw new HttpError(400,'invalid_integration');
  const actor=principal(res);
  res.json(await repos.transaction(async()=>{const result=await repos.integrations.run(actor,repos,kind as Parameters<typeof repos.integrations.run>[2],input);if(!result.replayed)await repos.identity.record(actor,'siza.integration.'+kind,result.id);return result;}));
 }));
 return router;
}
