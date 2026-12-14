import {Router} from 'express';
import {principal,requirePermission} from '../../../identity/router.ts';
import {asyncRoute,HttpError} from '../../../app/errors.ts';
import type {Repositories} from '../../../db/contracts.ts';
import {isEnvironment} from '../../../../shared/podium/environments.ts';
export function deliveryRouter(repos:Repositories){
 const router=Router({mergeParams:true});
 router.use(requirePermission('read'));
 const scoped=async(tenantId:string,projectId:string,environment:string)=>{if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(projectId)||!isEnvironment(environment))throw new HttpError(400,'invalid_delivery_scope');const project=await repos.podiumCatalog.requireProject(tenantId,projectId);if(!project.environments.includes(environment))throw new HttpError(404,'environment_not_found');return {tenantId,projectId,environment};};
 router.get('/:projectId/:environment',asyncRoute(async(req,res)=>{const actor=principal(res),s=await scoped(actor.tenantId,req.params.projectId,req.params.environment);if(!(await repos.podiumGovernance.teams.access(s,actor)).read)throw new HttpError(403,'project_grant_required');res.json(await repos.podiumDelivery.list(s));}));
 router.post('/:projectId/:environment/:action',asyncRoute(async(req,res)=>{
 const actor=principal(res),scope=await scoped(actor.tenantId,req.params.projectId,req.params.environment),action=req.params.action;
 const access=await repos.podiumGovernance.teams.access(scope,actor);if(!access.read)throw new HttpError(403,'project_grant_required');
 if(action==='local-runtime'){res.json(await repos.podiumDelivery.local.list(scope));return;}
 if(action==='local-drift'){res.json(await repos.podiumDelivery.local.drift(scope,req.body?.id));return;}
 if(action==='website-download'&&typeof req.body?.id==='string'){res.set('Cache-Control','no-store').json(await repos.podiumDelivery.websiteDownload(scope,req.body.id,req.body.path));return;}
 if(action==='ota-download'&&typeof req.body?.id==='string'){res.set('Cache-Control','no-store').json(await repos.podiumDelivery.otaDownload(scope,req.body.id,req.body.key));return;}
 if(action==='preview'){res.json(repos.podiumDelivery.preview(scope,req.body));return;}
 if(action==='inventory'){res.json(await repos.podiumDelivery.inventory(req.body));return;}
 if(action==='ota-evidence'&&typeof req.body?.id==='string'){res.json(await repos.podiumDelivery.artifacts.evidence(scope,req.body.id));return;}
 if(action==='website-evidence'&&typeof req.body?.id==='string'){res.json(await repos.podiumDelivery.websiteEvidence(scope,req.body.id));return;}
 if(action==='cost'){res.json(repos.podiumDelivery.cost(scope,req.body));return;}
 if(!access.write)throw new HttpError(403,'project_write_required');
 if(action==='domain-verify'){if(!access.admin)throw new HttpError(403,'forbidden');const proof=await repos.podiumDelivery.domainObservation(scope,req.body?.domain);res.json(await repos.transaction(async()=>{if(!(await repos.podiumGovernance.teams.access(scope,actor)).admin)throw new HttpError(403,'forbidden');const result=await repos.podiumDelivery.confirmDomain(scope,proof);await repos.identity.record(actor,'podium.delivery.domain-verify',scope.projectId+':'+scope.environment);return result;}));return;}
 const result=await repos.transaction(async()=>{
 const current=await repos.podiumGovernance.teams.access(scope,actor);if(!current.write)throw new HttpError(403,'project_write_required');
 if((action==='local-observe'||action==='local-reconcile'||action==='rollback'||action==='select'||action==='domain'||action==='transition'&&['approve','execute'].includes(req.body?.action))&&!current.admin)throw new HttpError(403,'forbidden');
 let row:unknown;
 if(action==='local-observe'||action==='local-reconcile'){await repos.podiumDelivery.fence(scope);row=action==='local-observe'?await repos.podiumDelivery.local.observe(scope,req.body):await repos.podiumDelivery.local.reconcile(scope,req.body);}
 else if(action==='propose')row=await repos.podiumDelivery.propose(scope,actor,req.body);
 else if(action==='profile')row=await repos.podiumDelivery.profile(scope,actor,req.body);
 else if(action==='mobile-artifacts'&&typeof req.body?.id==='string')row=await repos.podiumDelivery.stageMobile(scope,actor,req.body.id,req.body);
 else if(action==='website-artifacts'&&typeof req.body?.id==='string')row=await repos.podiumDelivery.stageWebsite(scope,actor,req.body.id,req.body);
 else if(action==='domain')row=await repos.podiumDelivery.domain(scope,req.body?.domain);
 else if(action==='transition'&&typeof req.body?.id==='string')row=await repos.podiumDelivery.transition(scope,actor,req.body.id,req.body);
 else if(action==='rollback'&&typeof req.body?.id==='string'&&typeof req.body?.currentId==='string'&&Number.isSafeInteger(req.body?.revision)&&req.body.revision>0)row=await repos.podiumDelivery.rollback(scope,actor,req.body.id,req.body.currentId,req.body.revision);
 else if(action==='select'&&typeof req.body?.id==='string'&&Number.isSafeInteger(req.body?.revision)&&req.body.revision>=0)row=await repos.podiumDelivery.select(scope,actor,req.body.id,req.body.revision);
 else throw new HttpError(400,'invalid_delivery_action');
 await repos.identity.record(actor,'podium.delivery.'+action,scope.projectId+':'+scope.environment);return row;
 });res.json(result);
 }));
 return router;
}
