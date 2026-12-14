import { Router } from 'express';
import type { Repositories } from '../../db/contracts.ts';
import { principal, requirePermission } from '../../identity/router.ts';
import { validName } from '../../../shared/validation.ts';
import { asyncRoute, HttpError } from '../../app/errors.ts';
import type { Job } from './scheduler.ts';
export function schedulerRouter(repos:Repositories){
  const router=Router();
  router.get('/jobs',requirePermission('write'),asyncRoute(async(_req,res)=>res.json({items:await repos.scheduler.list(principal(res))})));
  router.post('/jobs',requirePermission('write'),asyncRoute(async(req,res)=>{
    const {kind,feature,targetId,revision,dueAt}=req.body??{};
    if((kind!=='publish'&&kind!=='remind')||!['content-studio','cms','web-builder','task-master'].includes(feature)||!validName(targetId)||!Number.isSafeInteger(revision)||revision<1||typeof dueAt!=='string'||!Number.isFinite(Date.parse(dueAt))||Date.parse(dueAt)<=Date.now()||Date.parse(dueAt)>Date.now()+366*86400000)throw new HttpError(400,'invalid_schedule');
    const actor=principal(res);
    res.status(201).json(await repos.transaction(async()=>{const item=await repos.scheduler.enqueue(actor,repos,{kind,feature:feature as Job['feature'],targetId,revision,dueAt:new Date(dueAt)});await repos.identity.record(actor,'siza.job.schedule',item.id);return item;}));
  }));
  router.post('/jobs/:id/cancel',requirePermission('write'),asyncRoute(async(req,res)=>{
    if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);
    res.json(await repos.transaction(async()=>{const item=await repos.scheduler.cancel(actor,req.params.id);await repos.identity.record(actor,'siza.job.cancel',item.id);return item;}));
  }));
  router.get('/business-inbox',asyncRoute(async(_req,res)=>res.set('Cache-Control','no-store').json({items:await repos.business.events.inbox(principal(res),repos)})));
  router.post('/business-inbox/:id/read',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.json(await repos.transaction(()=>repos.business.events.markRead(principal(res),repos,req.params.id)));}));
  router.get('/business-events/dead',requirePermission('members'),asyncRoute(async(_req,res)=>res.set('Cache-Control','no-store').json({items:await repos.business.events.dead(principal(res))})));
  router.post('/business-events/:id/replay',requirePermission('members'),asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);res.json(await repos.transaction(async()=>{const value=await repos.business.events.replay(actor,req.params.id);await repos.identity.record(actor,'siza.business.event.replay',req.params.id);return value;}));}));
  router.get('/inbox',asyncRoute(async(_req,res)=>res.json({items:await repos.scheduler.inbox(principal(res))})));
  router.post('/inbox/:id/read',asyncRoute(async(req,res)=>{
    if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);
    res.json(await repos.transaction(()=>repos.scheduler.markRead(actor,req.params.id)));
  }));
  return router;
}
