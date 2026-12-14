import {Router} from 'express';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {isEnvironment} from '../../../shared/podium/environments.ts';
import {validName} from '../../../shared/validation.ts';
import {componentInput} from './catalog.ts';
const slug=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
export function portalRouter(repos:Repositories){
 const r=Router();r.use(requirePermission('read'));
 r.get('/projects',asyncRoute(async(req,res)=>{
 const actor=principal(res),after=req.query.after??'';if(after!==''&&!slug(after))throw new HttpError(400,'invalid_cursor');
 const admin=['owner','admin'].includes(actor.role);
 if(admin){res.json(await repos.podiumCatalog.list(actor.tenantId,String(after)));return;}
 const grants=await repos.podiumGovernance.teams.grants.find({tenantId:actor.tenantId,userId:actor.userId,expiresAt:{$gt:Date.now()},revokedAt:{$exists:false}},{projection:{projectId:1,environment:1}}).limit(1001).toArray();if(grants.length>1000)throw new HttpError(409,'portal_grant_limit');
 const ids=[...new Set(grants.map(g=>g.projectId))].sort().filter(x=>x>String(after)),rows=await repos.podiumCatalog.projects.find({tenantId:actor.tenantId,id:{$in:ids}}, {projection:{_id:0,tenantId:0}}).sort({id:1}).limit(51).toArray();
 const items=[];for(const p of rows.slice(0,50)){const environments=[];for(const e of p.environments){if(grants.some(g=>g.projectId===p.id&&g.environment===e)&&(await repos.podiumGovernance.teams.access({tenantId:actor.tenantId,projectId:p.id,environment:e},actor)).read)environments.push(e);}if(environments.length)items.push({...p,environments});}
 res.json({items,next:rows.length>50?rows[49].id:null});
 }));
 async function scope(tenantId:string,projectId:string,environment:string){if(!slug(projectId)||!isEnvironment(environment))throw new HttpError(400,'invalid_portal_scope');const project=await repos.podiumCatalog.requireProject(tenantId,projectId);if(!project.environments.includes(environment))throw new HttpError(404,'environment_not_found');return {project,s:{tenantId,projectId,environment}};}
 r.get('/:projectId/:environment',asyncRoute(async(req,res)=>{
 const actor=principal(res),{project,s}=await scope(actor.tenantId,req.params.projectId,req.params.environment),access=await repos.podiumGovernance.teams.access(s,actor);if(!access.read)throw new HttpError(403,'project_grant_required');
 const [components,delivery,runtime,storage,scorecards,jobs,observations,health]=await Promise.all([repos.podiumCatalog.listComponents(s.tenantId,s.projectId),repos.podiumDelivery.list(s),repos.podiumDelivery.local.list(s),repos.podiumGovernance.storage.list(s),repos.podiumGovernance.scorecards.list(s),repos.podiumDelivery.jobs.list(s),repos.podiumDelivery.observations.list(s),repos.podiumDelivery.local.healthReport(s)]);
 const statuses:Record<string,number>={};for(const item of delivery.items)statuses[item.status]=(statuses[item.status]??0)+1;
 res.set('Cache-Control','no-store').json({project:{id:project.id,name:project.name,environment:s.environment,revision:project.revision},access,components,delivery:{operations:delivery.items,counts:statuses,limits:delivery.limits,reservations:delivery.reservations,domains:delivery.domains,selections:delivery.selections},runtime,storage:storage.usage,jobs,observations,health,quality:{policyCount:scorecards.policies.length,activePolicy:scorecards.policies.find(p=>p.state==='active')?.revision??null},providerVerified:false});
 }));
 r.get('/:projectId/:environment/components',asyncRoute(async(req,res)=>{const actor=principal(res),{s}=await scope(actor.tenantId,req.params.projectId,req.params.environment),after=req.query.after??'';if(after!==''&&!slug(after))throw new HttpError(400,'invalid_cursor');if(!(await repos.podiumGovernance.teams.access(s,actor)).read)throw new HttpError(403,'project_grant_required');res.json(await repos.podiumCatalog.listComponents(s.tenantId,s.projectId,String(after)));}));
 r.post('/:projectId/:environment/components',asyncRoute(async(req,res)=>{const actor=principal(res),input=componentInput(req.body),expected=req.body?.expectedRevision;if(!input||!Number.isSafeInteger(expected)||expected<0)throw new HttpError(400,'invalid_component');res.json(await repos.transaction(async()=>{const {s}=await scope(actor.tenantId,req.params.projectId,req.params.environment);if(!(await repos.podiumGovernance.teams.access(s,actor)).admin)throw new HttpError(403,'project_admin_required');const row=await repos.podiumCatalog.saveComponent(s.tenantId,s.projectId,input,expected);await repos.identity.record(actor,'podium.portal.component',s.projectId+':'+row.id);return row;}));}));
 r.get('/:projectId/:environment/audit',asyncRoute(async(req,res)=>{const actor=principal(res),{s}=await scope(actor.tenantId,req.params.projectId,req.params.environment);if(!(await repos.podiumGovernance.teams.access(s,actor)).admin)throw new HttpError(403,'project_admin_required');const events=await repos.identity.audit(actor.tenantId);res.json({items:events.filter(x=>x.action.startsWith('podium.')&&(x.target===s.projectId||x.target===s.projectId+':'+s.environment)),bounded:true});}));
 return r;
}
