import type { Response } from 'express';
import { validatedHandler, HttpError as MiddlewareError } from '../../app/generated/middleware/dist/index.js';
import {businessCatalog} from '../../../shared/business.ts';
import {Router} from 'express';import rules from './closure-rules.cjs';import {validName} from '../../../shared/validation.ts';import {principal,requirePermission} from '../../identity/router.ts';import {asyncRoute,HttpError} from '../../app/errors.ts';import type {Repositories} from '../../db/contracts.ts';
export function supportRouter(repos:Repositories){
 const router=Router();
 router.use(async(req,res,next)=>{try{const actor=principal(res);await repos.business.entitlements.require(actor.tenantId,businessCatalog.tickets.capability);if(req.path.startsWith('/portal/knowledge'))await repos.business.entitlements.require(actor.tenantId,businessCatalog.knowledge_articles.capability);next();}catch(e){next(e);}});
 router.post('/portal/link',requirePermission('members'),asyncRoute(async(req,res)=>{const {userId,customerId,expectedRevision}=req.body??{};if(!validName(userId)||!validName(customerId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw new HttpError(400,'invalid_portal_link');const actor=principal(res);res.json(await repos.transaction(async()=>{const r=await repos.support.portal.bind(actor,repos,userId,customerId,expectedRevision);await repos.identity.record(actor,'siza.portal.link',userId);return r;}));}));
 router.post('/portal/revoke',requirePermission('members'),asyncRoute(async(req,res)=>{const {userId,revision}=req.body??{};if(!validName(userId)||!Number.isSafeInteger(revision)||revision<1)throw new HttpError(400,'invalid_portal_link');const actor=principal(res);res.json(await repos.transaction(async()=>{const r=await repos.support.portal.revoke(actor,repos,userId,revision);await repos.identity.record(actor,'siza.portal.revoke',userId);return r;}));}));
 router.post('/portal/tickets',asyncRoute(async(req,res)=>{
  const {requestId,subject,body,priority='normal'}=req.body??{};
  if(!validName(requestId)||typeof subject!=='string'||!subject.trim()||subject.length>256||typeof body!=='string'||!body.trim()||body.length>4000||!['low','normal','high','urgent'].includes(priority)||Object.keys(req.body??{}).some(k=>!['requestId','subject','body','priority'].includes(k)))throw new HttpError(400,'invalid_intake');
  const actor=principal(res);const value=await repos.transaction(async()=>{const result=await repos.support.portal.intake(actor,repos,{requestId,subject:subject.trim(),body:body.trim(),priority});if(!result.replayed)await repos.identity.record(actor,'siza.portal.intake',String(result.ticket.id));return result;});
  res.status(value.replayed?200:201).set('Cache-Control','no-store').json(value);
 }));
 router.get('/portal/knowledge',asyncRoute(async(req,res)=>{
  const {q='',categoryId}=req.query;if(typeof q!=='string'||q.length>120||categoryId!==undefined&&!validName(categoryId))throw new HttpError(400,'invalid_knowledge_query');
  res.set('Cache-Control','no-store').json(await repos.support.portal.knowledge(principal(res),repos,q,categoryId as string|undefined));
 }));
 router.post('/portal/knowledge/:id/feedback',asyncRoute(async(req,res)=>{
  if(!validName(req.params.id)||typeof req.body?.helpful!=='boolean')throw new HttpError(400,'invalid_feedback');const actor=principal(res);
  res.json(await repos.transaction(async()=>{const result=await repos.support.portal.rateArticle(actor,repos,req.params.id,req.body.helpful);await repos.identity.record(actor,'siza.portal.knowledge_feedback',result.id);return result;}));
 }));
 router.get('/portal/tickets',asyncRoute(async(_req,res)=>{res.set('Cache-Control','no-store').json(await repos.support.portal.list(principal(res),repos));}));
 router.get('/portal/tickets/:id',asyncRoute(async(req,res)=>{res.set('Cache-Control','no-store').json(await repos.support.portal.detail(principal(res),repos,req.params.id));}));
 router.post('/portal/tickets/:id/message',asyncRoute(async(req,res)=>{const body=req.body?.body;if(typeof body!=='string'||!body.trim()||body.length>4000)throw new HttpError(400,'invalid_message');const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{const r=await repos.support.portal.message(actor,repos,req.params.id,body);await repos.identity.record(actor,'siza.portal.message',req.params.id);return r;}));}));
 router.post('/portal/tickets/:id/rating',asyncRoute(async(req,res)=>{const {score,comment}=req.body??{};if(!Number.isInteger(score)||score<1||score>5||typeof comment!=='string'||comment.length>1000)throw new HttpError(400,'invalid_rating');const actor=principal(res);res.json(await repos.transaction(async()=>{const r=await repos.support.portal.rate(actor,repos,req.params.id,score,comment);await repos.identity.record(actor,'siza.portal.rating',req.params.id);return r;}));}));

 router.get('/tickets/:id',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.json(await repos.support.details(principal(res),repos,req.params.id));}));
 router.post('/tickets/:id/messages',requirePermission('write'),asyncRoute(async(req,res)=>{const {body,internal}=req.body??{};if(!validName(req.params.id)||typeof body!=='string'||!body.trim()||body.length>4000||typeof internal!=='boolean')throw new HttpError(400,'invalid_message');const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{const result=await repos.support.message(actor,repos,req.params.id,body,internal);await repos.identity.record(actor,'siza.support.message',result.id);return result;}));}));
 router.post('/tickets/:id/tags',requirePermission('write'),asyncRoute(async(req,res)=>{const tags=req.body?.tags;if(!validName(req.params.id)||!Array.isArray(tags)||tags.length>20||!tags.every(x=>typeof x==='string'&&x.trim()&&x.length<=40))throw new HttpError(400,'invalid_tags');let normalized:string[];try{normalized=rules.normalizeTags(tags);}catch{throw new HttpError(400,'invalid_tags');}const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.support.tags(actor,repos,req.params.id,normalized);await repos.identity.record(actor,'siza.support.tags',req.params.id);return result;}));}));
 router.post('/tickets/:id/escalate',requirePermission('write'),asyncRoute(async(req,res)=>{const {priority,reason}=req.body??{};if(!validName(req.params.id)||!['high','urgent'].includes(priority)||typeof reason!=='string'||!reason.trim()||reason.length>1000)throw new HttpError(400,'invalid_escalation');const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.support.escalate(actor,repos,req.params.id,priority,reason);await repos.identity.record(actor,'siza.support.escalate',req.params.id);return result;}));}));
 router.post('/tickets/:id/sla/:action',requirePermission('write'),asyncRoute(async(req,res)=>{
  const action=req.params.action;if(!validName(req.params.id)||(action!=='pause'&&action!=='resume'))throw new HttpError(400,'invalid_sla_action');
  const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.support.pause(actor,repos,req.params.id,action);await repos.identity.record(actor,'siza.support.sla.'+action,req.params.id);return result;}));
 }));
 router.post('/tickets/:id/merge',requirePermission('write'),asyncRoute(async(req,res)=>{
  const targetId=req.body?.targetId;if(!validName(req.params.id)||!validName(targetId))throw new HttpError(400,'invalid_merge');
  const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.support.merge(actor,repos,req.params.id,targetId);if(!result.replayed){await repos.identity.record(actor,'siza.support.merge',req.params.id);await repos.identity.record(actor,'siza.support.merge_received',targetId);}return result;}));
 }));
 router.post('/tickets/:id/attachments',requirePermission('write'),asyncRoute(async(req,res)=>{
  const {fileId,internal}=req.body??{};if(!validName(req.params.id)||!validName(fileId)||typeof internal!=='boolean')throw new HttpError(400,'invalid_attachment');
  const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{const result=await repos.support.attach(actor,repos,req.params.id,fileId,internal);await repos.identity.record(actor,'siza.support.attachment',req.params.id);return result;}));
 }));
 const upload = validatedHandler({
  params: { async safeParseAsync(input: unknown) {
   const id = (input as { id?: unknown } | undefined)?.id;
   return validName(id) ? { success: true as const, data: { id } } : { success: false as const, error: { issues: [] } };
  }},
  body: { async safeParseAsync(input: unknown) {
   const { filename, mime, contentBase64, internal } = (input ?? {}) as Record<string, unknown>;
   return typeof filename === 'string' && typeof mime === 'string' && typeof contentBase64 === 'string' && typeof internal === 'boolean'
    ? { success: true as const, data: { filename, mime, contentBase64, internal } }
    : { success: false as const, error: { issues: [] } };
  }},
 }, async (req, response) => {
  const res = response as Response, actor = principal(res), { id } = req.validated.params;
  res.status(201).json(await repos.transaction(async()=>{const result=await repos.support.uploadAttachment(actor,repos,id,req.validated.body);await repos.identity.record(actor,'siza.support.attachment',id);return result;}));
 });
 router.post('/tickets/:id/attachments/upload',requirePermission('write'),(req,res,next)=>upload(req,res,error=>
  next(error instanceof MiddlewareError && error.code === 'VALIDATION_ERROR' ? new HttpError(400,'invalid_attachment') : error)));
 router.get('/tickets/:id/attachments/:fileId',asyncRoute(async(req,res)=>{
  if(!validName(req.params.id)||!validName(req.params.fileId))throw new HttpError(400,'invalid_attachment');
  res.set('Cache-Control','no-store').json(await repos.support.attachment(principal(res),repos,req.params.id,req.params.fileId));
 }));
 router.post('/tickets/:id/rating',requirePermission('write'),asyncRoute(async(req,res)=>{
  const {score,comment}=req.body??{};if(!validName(req.params.id)||!Number.isInteger(score)||score<1||score>5||typeof comment!=='string'||comment.length>1000)throw new HttpError(400,'invalid_rating');
  const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{const result=await repos.support.recordRating(actor,repos,req.params.id,score,comment);await repos.identity.record(actor,'siza.support.rating_recorded',req.params.id);return result;}));
 }));
 router.post('/tickets/:id/assign',requirePermission('write'),asyncRoute(async(req,res)=>{
  const {userId,revision}=req.body??{};if(!validName(req.params.id)||!validName(userId)||!Number.isSafeInteger(revision)||revision<1)throw new HttpError(400,'invalid_assignment');
  const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.support.assign(actor,repos,req.params.id,userId,revision);await repos.identity.record(actor,'siza.support.assign',req.params.id);return result;}));
 }));
 router.get('/queues',asyncRoute(async(_req,res)=>res.json(await repos.support.queues(principal(res),repos))));
 router.post('/queues',requirePermission('write'),asyncRoute(async(req,res)=>{
  const {name,memberIds,id,revision}=req.body??{};
  if(typeof name!=='string'||!name.trim()||name.length>120||!Array.isArray(memberIds)||memberIds.length>100||!memberIds.every(validName)||(id!==undefined&&(!validName(id)||!Number.isSafeInteger(revision)||revision<1)))throw new HttpError(400,'invalid_queue');
  const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.support.saveQueue(actor,repos,name.trim(),[...new Set<string>(memberIds)],id,revision);await repos.identity.record(actor,'siza.support.queue.save',result.id);return result;}));
 }));
 router.post('/routing/:priority',requirePermission('write'),asyncRoute(async(req,res)=>{
  const {queueId}=req.body??{},priority=req.params.priority;
  if(!['low','normal','high','urgent'].includes(priority)||(queueId!==null&&!validName(queueId)))throw new HttpError(400,'invalid_routing');
  const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.support.route(actor,repos,priority,queueId);await repos.identity.record(actor,'siza.support.route',priority);return result;}));
 }));
 router.post('/tickets/:id/queue',requirePermission('write'),asyncRoute(async(req,res)=>{
  const {queueId,revision}=req.body??{};
  if(!validName(req.params.id)||(queueId!==null&&!validName(queueId))||!Number.isSafeInteger(revision)||revision<1)throw new HttpError(400,'invalid_queue_move');
  const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.support.moveQueue(actor,repos,req.params.id,queueId,revision);await repos.identity.record(actor,'siza.support.queue.move',req.params.id);return result;}));
 }));
 router.get('/sla/settings',asyncRoute(async(_req,res)=>res.json(await repos.support.getSlaSettings(principal(res),repos))));
 router.post('/sla/settings',requirePermission('write'),asyncRoute(async(req,res)=>{const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.support.saveSlaSettings(actor,repos,req.body);await repos.identity.record(actor,'siza.support.sla.settings',actor.tenantId);return result;}));}));
 return router;
}
