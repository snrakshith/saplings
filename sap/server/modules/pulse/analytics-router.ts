import {Router} from 'express';
import {eventScope,jsonObject} from '../../../shared/validation.ts';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {trends,funnel,retention} from './analytics.ts';
const validEvent=(value:unknown):value is string=>typeof value==='string'&&!!value.trim()&&value.length<=120;
export function analyticsRouter(repos:Repositories){
 const r=Router();r.use(requirePermission('members'));
 const subject=(x:unknown):x is string=>typeof x==='string'&&x.trim().length>0&&x.length<=200;
 r.post('/identify',asyncRoute(async(req,res)=>{const scope=eventScope(req.body),{distinctId,properties={},anonymousId}=req.body??{};if(!scope||!subject(distinctId)||!jsonObject(properties)||(anonymousId!==undefined&&!subject(anonymousId)))throw new HttpError(400,'invalid_profile');const actor=principal(res);res.json(await repos.transaction(async()=>{const profile=await repos.pulseAnalytics.identify(actor.tenantId,scope,distinctId,properties,anonymousId);await repos.identity.record(actor,'pulse.profile.identify',distinctId);return profile;}));}));
 r.get('/profile',asyncRoute(async(req,res)=>{const scope=eventScope(req.query);if(!scope||!subject(req.query.distinctId))throw new HttpError(400,'invalid_profile');res.json(await repos.pulseAnalytics.profile(principal(res).tenantId,scope,req.query.distinctId));}));
 r.post('/:report',asyncRoute(async(req,res)=>{
  const scope=eventScope(req.body),{days=14,event,steps}=req.body??{};
  if(!scope||!Number.isInteger(days)||days<1||days>90|| (event!==undefined&&!validEvent(event)))throw new HttpError(400,'invalid_analytics_scope');
  const report=req.params.report;if(!['trends','funnel','retention'].includes(report))throw new HttpError(404,'analytics_not_found');
  if(report==='funnel'&&(!Array.isArray(steps)||steps.length<2||steps.length>8||!steps.every(validEvent)))throw new HttpError(400,'invalid_funnel_steps');
  if(report==='retention'&&!validEvent(event))throw new HttpError(400,'invalid_retention_event');
  const asOf=new Date(),rows=await repos.pulseAnalytics.window(principal(res).tenantId,scope,days,asOf,report==='funnel'?undefined:event);
  const items=report==='trends'?trends(rows):report==='funnel'?funnel(rows,steps):retention(rows,event,asOf);
  res.json({days,asOf:asOf.toISOString(),timeBasis:'receivedAt',cohortBasis:'first event in selected window',items});
 }));
 return r;
}
