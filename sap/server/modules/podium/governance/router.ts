import {Router} from 'express';
import {principal,requirePermission} from '../../../identity/router.ts';
import {asyncRoute,HttpError} from '../../../app/errors.ts';
import type {Repositories} from '../../../db/contracts.ts';
import {isEnvironment} from '../../../../shared/podium/environments.ts';
import {validName} from '../../../../shared/validation.ts';
export function governanceRouter(repos:Repositories){
 const router=Router(),g=repos.podiumGovernance;
 const scope=async(tenantId:string,projectId:string,environment:string)=>{if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(projectId)||!isEnvironment(environment))throw new HttpError(400,'invalid_governance_scope');const p=await repos.podiumCatalog.requireProject(tenantId,projectId);if(!p.environments.includes(environment))throw new HttpError(404,'environment_not_found');return {tenantId,projectId,environment};};
 router.get('/:projectId/:environment',asyncRoute(async(req,res)=>{const actor=principal(res),s=await scope(actor.tenantId,req.params.projectId,req.params.environment),access=await g.teams.access(s,actor);if(!access.read)throw new HttpError(403,'project_grant_required');res.set('Cache-Control','no-store').json({access,storage:await g.storage.list(s),scorecards:await g.scorecards.list(s),...(access.admin?{directory:await g.teams.list(s,actor)}:{})});}));
 router.post('/:projectId/:environment/:action',asyncRoute(async(req,res)=>{
 const actor=principal(res),s=await scope(actor.tenantId,req.params.projectId,req.params.environment),access=await g.teams.access(s,actor),a=req.params.action,raw=req.body;
 if(!access.read)throw new HttpError(403,'project_grant_required');
 if(a==='release-checklist'){res.json(await g.scorecards.checklist(s,raw));return;}
 if(a==='scorecard-report'&&typeof raw?.commit==='string'){res.json(await g.scorecards.report(s,raw.commit));return;}
 if(a==='storage-download'&&typeof raw?.key==='string'){res.set('Cache-Control','no-store').json(await g.storage.download(s,raw.key));return;}
 if(a==='team-role-preview'){if(!access.admin)throw new HttpError(403,'forbidden');res.set('Cache-Control','no-store').json(await g.teams.previewRole(s,actor,raw));return;}
 if(a==='team-invitations'){res.set('Cache-Control','no-store').json({items:await g.teams.listInvites(s,actor)});return;}
 if(['team-invite','team-invite-decision','team-invite-revoke'].includes(a)){res.set('Cache-Control','no-store').json(await repos.transaction(async()=>{
 const row=a==='team-invite'?await g.teams.invite(s,actor,raw,repos):a==='team-invite-decision'?await g.teams.decideInvite(s,actor,raw):await g.teams.revokeInvite(s,actor,raw);
 await repos.identity.record(actor,'podium.governance.'+a,s.projectId+':'+s.environment);return row;}));return;}
 if(!access.write)throw new HttpError(403,'project_write_required');
 const result=await repos.transaction(async()=>{
 const current=await g.teams.access(s,actor);if(!current.write)throw new HttpError(403,'project_write_required');
 let r:unknown;
 if(a==='storage-reserve')r=await g.storage.reserve(s,actor,raw);
 else if(a==='storage-upload')r=await g.storage.upload(s,actor,raw);
 else if(a==='storage-delete-request')r=await g.storage.proposeDelete(s,actor,raw);
 else{
 if(!current.admin)throw new HttpError(403,'forbidden');
 if(a==='team-save')r=await g.teams.save(s,actor,raw,repos);
 else if(a==='team-role')r=await g.teams.role(s,actor,raw);
 else if(a==='team-role-archive')r=await g.teams.archiveRole(s,actor,raw);
 else if(a==='team-assign')r=await g.teams.assign(s,actor,raw);
 else if(a==='team-transfer')r=await g.teams.transfer(s,actor,raw,repos);
 else if(a==='team-transfer-approve'&&validName(raw?.id))r=await g.teams.approveTransfer(s,actor,raw.id,repos);
 else if(a==='grant-issue')r=await g.teams.grant(s,actor,raw,repos);
 else if(a==='grant-revoke'&&validName(raw?.id)&&Number.isSafeInteger(raw?.revision))r=await g.teams.revoke(s,actor,raw.id,raw.revision);
 else if(a==='scorecard-key')r=await g.scorecards.register(s,actor,raw);
 else if(a==='scorecard-key-revoke'&&validName(raw?.id))r=await g.scorecards.revoke(s,actor,raw.id);
 else if(a==='scorecard-draft')r=await g.scorecards.draft(s,actor,raw);
 else if(a==='scorecard-approve')r=await g.scorecards.approve(s,actor,raw);
 else if(a==='scorecard-ingest')r=await g.scorecards.ingest(s,actor,raw);
 else if(a==='storage-delete-decide'&&validName(raw?.id)&&typeof raw.approve==='boolean')r=await g.storage.decideDelete(s,actor,raw.id,raw.approve);
 else throw new HttpError(400,'invalid_governance_action');
 }
 await repos.identity.record(actor,'podium.governance.'+a,s.projectId+':'+s.environment);return r;
 });res.json(result);
 }));
 return router;
}
