import {Router} from 'express';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {validName} from '../../../shared/validation.ts';
import {projectInput} from './projects.ts';
import {HarborUpstreams} from './upstream.ts';
import {refreshHealth} from './runtime.ts';
export function harborRouter(repos:Repositories,upstreams=HarborUpstreams.configured(process.env)){
 const r=Router();r.use(requirePermission('members'));
 r.get('/projects',asyncRoute(async(_req,res)=>res.json({items:await repos.harborProjects.list(principal(res).tenantId)})));
 r.post('/projects',asyncRoute(async(req,res)=>{const input=projectInput(req.body),{id,revision}=req.body??{};if(!input||(id!==undefined&&(!validName(id)||!Number.isSafeInteger(revision)||revision<1)))throw new HttpError(400,'invalid_project');const actor=principal(res);res.status(id?200:201).json(await repos.transaction(async()=>{if(id)await repos.harbor.fence({tenantId:actor.tenantId,projectId:id});const item=await repos.harborProjects.save(actor.tenantId,input,id,revision);await repos.identity.record(actor,'harbor.project.save',item.id);return item;}));}));
 const scope=async(tenantId:string,projectId:string)=>{if(!validName(projectId))throw new HttpError(400,'invalid_gateway_project');await repos.harborProjects.require(tenantId,projectId);return {tenantId,projectId};};
 r.get('/projects/:id',asyncRoute(async(req,res)=>{const s=await scope(principal(res).tenantId,req.params.id);res.set('Cache-Control','no-store').json({...await repos.harbor.inventory(s),bindings:[...upstreams.ids(s)],gatewayPath:'/api/gateway/harbor/'+s.tenantId+'/'+s.projectId});}));
 r.get('/projects/:id/logs',asyncRoute(async(req,res)=>{const s=await scope(principal(res).tenantId,req.params.id),after=req.query.after;if(after!==undefined&&typeof after!=='string')throw new HttpError(400,'invalid_log_cursor');res.set('Cache-Control','no-store').json(await repos.harbor.report(s,after));}));
 r.post('/projects/:id/health',asyncRoute(async(req,res)=>{const actor=principal(res),s=await scope(actor.tenantId,req.params.id),id=req.body?.id;if(!validName(id))throw new HttpError(400,'invalid_gateway_route');const route=await repos.harbor.routes.findOne({...s,id:{$eq:id}});if(!route)throw new HttpError(404,'gateway_route_not_found');const health=await refreshHealth(repos,upstreams,s,route);await repos.transaction(()=>repos.identity.record(actor,'harbor.health.refresh',s.projectId+':'+id));res.json({items:health});}));
 r.post('/projects/:id/:action',asyncRoute(async(req,res)=>{
 const actor=principal(res),s=await scope(actor.tenantId,req.params.id),action=req.params.action,raw=req.body;
 const result=await repos.transaction(async()=>{
 await repos.harborProjects.require(s.tenantId,s.projectId);let row:unknown;
 if(action==='route-save')row=await repos.harbor.route(s,raw,upstreams.ids(s));
 else if(action==='consumer-save')row=await repos.harbor.consumer(s,raw,async id=>(await repos.identity.members(s.tenantId)).some(m=>m.userId===id&&m.active));
 else if(action==='rule-save')row=await repos.harbor.rule(s,raw);
 else if(action==='key-issue')row=await repos.harbor.issue(s,raw);
 else if(action==='key-rotate'&&validName(raw?.id)&&Number.isSafeInteger(raw?.expectedRevision)&&raw.expectedRevision>0)row=await repos.harbor.rotate(s,raw.id,raw.expectedRevision);
 else if(action==='key-revoke'&&validName(raw?.id)&&Number.isSafeInteger(raw?.expectedRevision)&&raw.expectedRevision>0)row=await repos.harbor.revoke(s,raw.id,raw.expectedRevision);
 else if(action==='remove'&&validName(raw?.id)&&typeof raw?.kind==='string'&&Number.isSafeInteger(raw?.expectedRevision))row=await repos.harbor.remove(s,raw.kind,raw.id,raw.expectedRevision);
 else throw new HttpError(400,'invalid_gateway_action');
 await repos.identity.record(actor,'harbor.'+action,s.projectId);return row;
 });res.set('Cache-Control','no-store').json(result);
 }));
 return r;
}
