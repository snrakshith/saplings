import {Router} from 'express';
import {principal,requirePermission} from '../../../identity/router.ts';
import {asyncRoute,HttpError} from '../../../app/errors.ts';
import type {Repositories} from '../../../db/contracts.ts';
import {isEnvironment} from '../../../../shared/podium/environments.ts';
export function deliveryRouter(repos:Repositories){
 const router=Router({mergeParams:true});
 router.use(requirePermission('members'));
 const scoped=async(tenantId:string,projectId:string,environment:string)=>{if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(projectId)||!isEnvironment(environment))throw new HttpError(400,'invalid_delivery_scope');const project=await repos.podiumCatalog.requireProject(tenantId,projectId);if(!project.environments.includes(environment))throw new HttpError(404,'environment_not_found');return {tenantId,projectId,environment};};
 router.get('/:projectId/:environment',asyncRoute(async(req,res)=>res.json(await repos.podiumDelivery.list(await scoped(principal(res).tenantId,req.params.projectId,req.params.environment)))));
 router.post('/:projectId/:environment/:action',asyncRoute(async(req,res)=>{
 const actor=principal(res),scope=await scoped(actor.tenantId,req.params.projectId,req.params.environment),action=req.params.action;
 if(action==='preview'){res.json(repos.podiumDelivery.preview(scope,req.body));return;}
 if(action==='cost'){res.json(repos.podiumDelivery.cost(scope,req.body));return;}
 const result=await repos.transaction(async()=>{
 let row:unknown;
 if(action==='propose')row=await repos.podiumDelivery.propose(scope,actor,req.body);
 else if(action==='profile')row=await repos.podiumDelivery.profile(scope,actor,req.body);
 else if(action==='domain')row=await repos.podiumDelivery.domain(scope,req.body?.domain);
 else if(action==='transition'&&typeof req.body?.id==='string')row=await repos.podiumDelivery.transition(scope,actor,req.body.id,req.body);
 else if(action==='select'&&typeof req.body?.id==='string'&&Number.isSafeInteger(req.body?.revision)&&req.body.revision>=0)row=await repos.podiumDelivery.select(scope,actor,req.body.id,req.body.revision);
 else throw new HttpError(400,'invalid_delivery_action');
 await repos.identity.record(actor,'podium.delivery.'+action,scope.projectId+':'+scope.environment);return row;
 });res.json(result);
 }));
 return router;
}
