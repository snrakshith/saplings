import { Router } from 'express';
import { validName } from '../../../shared/validation.ts';
import { assessmentInput } from '../../../shared/learning.ts';
import { principal, requirePermission } from '../../identity/router.ts';
import { asyncRoute, HttpError } from '../../app/errors.ts';
import type { Repositories } from '../../db/contracts.ts';

export function learningRouter(repos: Repositories) {
  const router = Router();
  router.get('/:id/media',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_course');res.set('Cache-Control','no-store').json({items:await repos.learning.media.list(principal(res),repos,req.params.id)});}));
  router.get('/:id/media/:media',asyncRoute(async(req,res)=>{if(!validName(req.params.id)||!validName(req.params.media))throw new HttpError(400,'invalid_id');res.set('Cache-Control','no-store').json(await repos.learning.media.read(principal(res),repos,req.params.id,req.params.media));}));
  router.post('/:id/media',requirePermission('write'),asyncRoute(async(req,res)=>{const {revision,sectionId,fileId,preview=false}=req.body??{};if(!validName(req.params.id)||!validName(sectionId)||!validName(fileId)||!Number.isSafeInteger(revision)||revision<1||typeof preview!=='boolean')throw new HttpError(400,'invalid_media');const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{const item=await repos.learning.media.attach(actor,repos,req.params.id,revision,sectionId,fileId,preview);await repos.identity.record(actor,'siza.learning.media.attach',item.id);return item;}));}));
  router.post('/:id/media/:media/remove',requirePermission('write'),asyncRoute(async(req,res)=>{const revision=req.body?.revision;if(!validName(req.params.id)||!validName(req.params.media)||!Number.isSafeInteger(revision)||revision<1)throw new HttpError(400,'invalid_media');const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.learning.media.remove(actor,repos,req.params.id,req.params.media,revision);await repos.identity.record(actor,'siza.learning.media.remove',req.params.media);return result;}));}));
  router.get('/:id/curriculum',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_course');res.json(await repos.learning.curriculum(principal(res),req.params.id));}));
  router.get('/:id/journey',asyncRoute(async(req,res)=>{
    if(!validName(req.params.id))throw new HttpError(400,'invalid_course');
    res.set('Cache-Control','no-store').json(await repos.learning.journey(principal(res),req.params.id));
  }));
  router.post('/:id/navigation',asyncRoute(async(req,res)=>{
    const {revision,sectionId,action}=req.body??{};if(!validName(req.params.id)||!validName(sectionId)||!Number.isSafeInteger(revision)||revision<1||!['bookmark','unbookmark','resume'].includes(action))throw new HttpError(400,'invalid_navigation');
    const actor=principal(res);res.json(await repos.transaction(()=>repos.learning.saveNavigation(actor,req.params.id,revision,sectionId,action)));
  }));
  router.get('/:id/certificate/:certificate',asyncRoute(async(req,res)=>{
    if(!validName(req.params.id)||!validName(req.params.certificate))throw new HttpError(400,'invalid_id');
    res.set('Cache-Control','no-store').json(await repos.learning.certificateStatus(principal(res),req.params.id,req.params.certificate));
  }));
  router.get('/:id/assessment', asyncRoute(async (req,res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_course');
    res.json(await repos.learning.assessment(principal(res), req.params.id));
  }));
  router.post('/:id/assessment', requirePermission('write'), asyncRoute(async (req,res) => {
    const input = assessmentInput(req.body);
    if (!validName(req.params.id) || !input) throw new HttpError(400, 'invalid_assessment');
    const actor = principal(res);
    res.json(await repos.transaction(async () => { const result = await repos.learning.setAssessment(actor, req.params.id, input); await repos.identity.record(actor, 'siza.lms.assessment', req.params.id); return result; }));
  }));
  router.post('/:id/enroll', asyncRoute(async (req,res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_course');
    const actor = principal(res);
    res.json(await repos.transaction(async () => { const result = await repos.learning.enroll(actor, req.params.id); await repos.identity.record(actor, 'siza.lms.enroll', req.params.id); return result; }));
  }));
  router.get('/:id/enrollment-requests',requirePermission('write'),asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_course');res.json({items:await repos.learning.pendingEnrollments(principal(res),req.params.id)});}));
  router.post('/:id/approve', requirePermission('write'), asyncRoute(async (req,res) => {
    const actor = principal(res), userId = req.body?.userId;
    if (!validName(req.params.id) || !validName(userId) || !(await repos.identity.members(actor.tenantId)).some(m => m.userId === userId && m.active)) throw new HttpError(400, 'invalid_learner');
    res.json(await repos.transaction(async () => { const result = await repos.learning.approve(actor, req.params.id, userId); await repos.identity.record(actor, 'siza.lms.approve', userId); return result; }));
  }));
  router.post('/:id/attempt', asyncRoute(async (req,res) => {
    const answers: unknown = req.body?.answers;
    if (!validName(req.params.id) || !Array.isArray(answers) || !answers.length || answers.length > 30 || !answers.every(x => Number.isInteger(x) && x >= 0)) throw new HttpError(400, 'invalid_answers');
    const actor = principal(res);
    res.json(await repos.transaction(async () => { const result = await repos.learning.attempt(actor, req.params.id, answers); await repos.identity.record(actor, 'siza.lms.attempt', result.id); return result; }));
  }));
  router.post('/:id/certificate', asyncRoute(async (req,res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_course');
    const actor = principal(res);
    res.json(await repos.transaction(async () => { const result = await repos.learning.certificate(actor, req.params.id); await repos.identity.record(actor, 'siza.lms.certificate', result.id); return result; }));
  }));
  router.post('/:id/certificate/:certificate/restart',asyncRoute(async(req,res)=>{
    if(!validName(req.params.id)||!validName(req.params.certificate))throw new HttpError(400,'invalid_id');
    const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.learning.restartCertification(actor,req.params.id,req.params.certificate);await repos.identity.record(actor,'siza.lms.certificate.restart',req.params.certificate);return result;}));
  }));
  router.get('/:id/report', requirePermission('write'), asyncRoute(async (req,res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_course');
    res.json(await repos.learning.report(principal(res), req.params.id));
  }));
  router.post('/:id/certificate/:certificate/revoke', requirePermission('write'), asyncRoute(async (req,res) => {
    if (!validName(req.params.id) || !validName(req.params.certificate)) throw new HttpError(400, 'invalid_id');
    const actor = principal(res);
    res.json(await repos.transaction(async () => { const result = await repos.learning.revoke(actor, req.params.id, req.params.certificate); await repos.identity.record(actor, 'siza.lms.certificate.revoke', req.params.certificate); return result; }));
  }));
  return router;
}
