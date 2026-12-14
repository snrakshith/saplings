import {randomUUID,randomBytes,createHash} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {Principal} from '../../../../shared/identity.ts';
import type {RuntimeScope} from '../../../../shared/podium/delivery/index.ts';
import type {Repositories} from '../../../db/contracts.ts';
import {transactionOptions} from '../../../db/transaction.ts';
import {HttpError} from '../../../app/errors.ts';
import {jsonObject,validName} from '../../../../shared/validation.ts';
import {rules,type Rules} from './team-rules.ts';
type Team={tenantId:string;projectId:string;id:string;name:string;owner:string;members:string[];revision:number};
type TeamRole={tenantId:string;projectId:string;teamId:string;id:string;name:string;rules:Rules;revision:number;status?:'active'|'archived'};
type Assignment={tenantId:string;projectId:string;teamId:string;userId:string;roleId:string};
type Grant=RuntimeScope&{id:string;userId:string;permission:'read'|'write';expiresAt:number;revokedAt?:number;revision:number;issuedBy:string};
type Invitation=RuntimeScope&{teamId:string;id:string;recipient:string;issuer:string;digest:string;state:'pending'|'accepted'|'rejected'|'revoked';expiresAt:number;revision:number};
const inviteDigest=(token:string)=>createHash('sha256').update(token).digest('hex');
type Transfer={tenantId:string;projectId:string;teamId:string;id:string;requester:string;target:string;expectedRevision:number;state:'pending'|'approved';expiresAt:number};
const admin=(actor:Principal)=>{if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');};
const slug=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
const present=<T extends {tenantId:string}>(row:T)=>{const {tenantId:_tenant,...rest}=row;return rest;};
export class GovernanceTeams{
 readonly invitations:Collection<Invitation>;readonly teams:Collection<Team>;readonly roles:Collection<TeamRole>;readonly assignments:Collection<Assignment>;readonly grants:Collection<Grant>;readonly transfers:Collection<Transfer>;
 constructor(db:Db){this.invitations=db.collection('sap_podium_team_invites');this.teams=db.collection<Team>('sap_podium_teams');this.roles=db.collection<TeamRole>('sap_podium_team_roles');this.assignments=db.collection<Assignment>('sap_podium_team_assignments');this.grants=db.collection<Grant>('sap_podium_project_grants');this.transfers=db.collection<Transfer>('sap_podium_team_transfers');}
 async initialize(){await Promise.all([this.invitations.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true}),this.invitations.createIndex({tenantId:1,projectId:1,environment:1,teamId:1,recipient:1,state:1}),this.teams.createIndex({tenantId:1,projectId:1,id:1},{unique:true}),this.roles.createIndex({tenantId:1,projectId:1,teamId:1,id:1},{unique:true}),this.assignments.createIndex({tenantId:1,projectId:1,teamId:1,userId:1},{unique:true}),this.grants.createIndex({tenantId:1,projectId:1,environment:1,id:1},{unique:true}),this.transfers.createIndex({tenantId:1,projectId:1,teamId:1,id:1},{unique:true})]);}
 async active(repos:Repositories,tenantId:string,id:string){if(!(await repos.identity.members(tenantId)).some(m=>m.userId===id&&m.active))throw new HttpError(400,'invalid_team_member');}
 async list(scope:RuntimeScope,actor:Principal){admin(actor);const project={tenantId:scope.tenantId,projectId:scope.projectId};return {teams:(await this.teams.find(project,transactionOptions()).limit(100).toArray()).map(present),roles:(await this.roles.find(project,transactionOptions()).limit(200).toArray()).map(present),assignments:(await this.assignments.find(project,transactionOptions()).limit(500).toArray()).map(present),grants:(await this.grants.find(scope,transactionOptions()).limit(200).toArray()).map(present),transfers:(await this.transfers.find(project,transactionOptions()).limit(100).toArray()).map(present)};}
 async save(scope:RuntimeScope,actor:Principal,raw:unknown,repos:Repositories){
 admin(actor);if(!jsonObject(raw)||!slug(raw.id)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>100||!validName(raw.owner)||!Array.isArray(raw.members)||raw.members.length>50||!raw.members.every(validName)||typeof raw.expectedRevision!=='number'||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)throw new HttpError(400,'invalid_team');
 const members=[...new Set([raw.owner,...raw.members as string[]])];for(const id of members)await this.active(repos,scope.tenantId,id);
 const filter={tenantId:scope.tenantId,projectId:scope.projectId,id:raw.id},old=await this.teams.findOne(filter,transactionOptions());if((old?.revision??0)!==raw.expectedRevision||old&&old.owner!==raw.owner)throw new HttpError(409,'team_revision_or_owner_conflict');
 if(!old&&await this.teams.countDocuments({tenantId:scope.tenantId,projectId:scope.projectId},transactionOptions())>=100)throw new HttpError(409,'team_limit');
 const row:Team={...filter,name:raw.name.trim(),owner:raw.owner,members,revision:raw.expectedRevision+1};
 if(old){const r=await this.teams.replaceOne({...filter,revision:old.revision},row,transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'team_revision_conflict');await this.assignments.deleteMany({tenantId:scope.tenantId,projectId:scope.projectId,teamId:row.id,userId:{$nin:members}},transactionOptions());}else await this.teams.insertOne(row,transactionOptions());return present(row);
 }
 private async roleImpact(scope:RuntimeScope,actor:Principal,raw:unknown){
 admin(actor);if(actor.tenantId!==scope.tenantId||!jsonObject(raw)||!slug(raw.teamId)||!slug(raw.id)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>100||typeof raw.expectedRevision!=='number'||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<1)throw new HttpError(400,'invalid_team_role');
 const filter={tenantId:scope.tenantId,projectId:scope.projectId,teamId:raw.teamId,id:raw.id};
 const old=await this.roles.findOne(filter,transactionOptions());
 if(!old||old.status==='archived'||old.revision!==raw.expectedRevision)throw new HttpError(409,'team_role_revision_conflict');
 let after:Rules;try{after=rules(raw.rules);}catch{throw new HttpError(400,'invalid_team_rules');}
 const affected=(await this.assignments.find({tenantId:scope.tenantId,projectId:scope.projectId,teamId:raw.teamId,roleId:raw.id},transactionOptions()).sort({userId:1}).limit(201).toArray()).map(x=>x.userId);
 if(affected.length>200)throw new HttpError(409,'team_role_impact_limit');
 const digest=createHash('sha256').update(JSON.stringify([scope.tenantId,scope.projectId,raw.teamId,raw.id,old.revision,raw.name.trim(),after,affected])).digest('hex');
 return {affected,before:old.rules,after,digest,revision:old.revision};
 }
 async previewRole(scope:RuntimeScope,actor:Principal,raw:unknown){return this.roleImpact(scope,actor,raw);}
 async archiveRole(scope:RuntimeScope,actor:Principal,raw:unknown){
 admin(actor);if(actor.tenantId!==scope.tenantId||!transactionOptions().session||!jsonObject(raw)||!slug(raw.teamId)||!slug(raw.id)||typeof raw.expectedRevision!=='number'||!Number.isSafeInteger(raw.expectedRevision))throw new HttpError(400,'invalid_team_role');
 const project={tenantId:scope.tenantId,projectId:scope.projectId},filter={...project,teamId:raw.teamId,id:raw.id,revision:raw.expectedRevision,status:{$ne:'archived' as const}};
 const old=await this.roles.findOne(filter,transactionOptions());if(!old)throw new HttpError(409,'team_role_revision_conflict');
 if(await this.assignments.findOne({...project,teamId:raw.teamId,roleId:raw.id},transactionOptions()))throw new HttpError(409,'team_role_active_assignments');
 const result=await this.roles.findOneAndUpdate(filter,{$set:{status:'archived'},$inc:{revision:1}},{...transactionOptions(),returnDocument:'after'});if(!result)throw new HttpError(409,'team_role_revision_conflict');return present(result);
 }
 async role(scope:RuntimeScope,actor:Principal,raw:unknown){
 admin(actor);if(actor.tenantId!==scope.tenantId||!transactionOptions().session||!jsonObject(raw)||!slug(raw.teamId)||!slug(raw.id)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.length>100||typeof raw.expectedRevision!=='number'||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)throw new HttpError(400,'invalid_team_role');
 const project={tenantId:scope.tenantId,projectId:scope.projectId};if(!await this.teams.findOne({...project,id:raw.teamId},transactionOptions()))throw new HttpError(404,'team_not_found');
 let parsed:Rules;try{parsed=rules(raw.rules);}catch{throw new HttpError(400,'invalid_team_rules');}
 const filter={...project,teamId:raw.teamId,id:raw.id},old=await this.roles.findOne(filter,transactionOptions());if((old?.revision??0)!==raw.expectedRevision||old?.status==='archived')throw new HttpError(409,'team_role_revision_conflict');
 if(old){const review=await this.roleImpact(scope,actor,raw);if(review.digest!==raw.reviewDigest)throw new HttpError(409,'team_role_review_required');}
 if(!old&&await this.roles.countDocuments(project,transactionOptions())>=200)throw new HttpError(409,'team_role_limit');
 const row:TeamRole={...filter,name:raw.name.trim(),rules:parsed,revision:raw.expectedRevision+1,status:'active'};if(old){const r=await this.roles.replaceOne({...filter,revision:old.revision},row,transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'team_role_revision_conflict');}else await this.roles.insertOne(row,transactionOptions());return present(row);
 }
 async assign(scope:RuntimeScope,actor:Principal,raw:unknown){
 admin(actor);if(actor.tenantId!==scope.tenantId||!transactionOptions().session||!jsonObject(raw)||!slug(raw.teamId)||(raw.roleId!==null&&!slug(raw.roleId))||!validName(raw.userId))throw new HttpError(400,'invalid_team_assignment');
 const project={tenantId:scope.tenantId,projectId:scope.projectId},team=await this.teams.findOne({...project,id:{$eq:raw.teamId},members:{$eq:raw.userId}},transactionOptions());
 if(!team||team.owner===raw.userId||raw.expectedRevision!==undefined&&raw.expectedRevision!==team.revision)throw new HttpError(409,'team_assignment_unavailable');
 // A write fence on the role prevents concurrent archival or impact review racing assignment changes.
 if(typeof raw.roleId==='string'){
 const role=await this.roles.findOne({...project,teamId:raw.teamId,id:raw.roleId,status:{$ne:'archived'}},transactionOptions());
 if(!role)throw new HttpError(404,'team_assignment_unavailable');
 if(!(await this.roles.updateOne({...project,teamId:raw.teamId,id:role.id,revision:role.revision,status:{$ne:'archived'}},{$inc:{revision:1}},transactionOptions())).modifiedCount)throw new HttpError(409,'team_role_revision_conflict');
 }
 if(!(await this.teams.updateOne({...project,id:team.id,revision:team.revision},{$inc:{revision:1}},transactionOptions())).modifiedCount)throw new HttpError(409,'team_revision_conflict');
 const filter={...project,teamId:raw.teamId,userId:raw.userId};
 if(raw.roleId===null){await this.assignments.deleteOne(filter,transactionOptions());return {teamId:team.id,userId:raw.userId,roleId:null};}
 const row:Assignment={...filter,roleId:raw.roleId as string};await this.assignments.replaceOne(filter,row,{...transactionOptions(),upsert:true});return present(row);
 }
 private async invitationAuthority(scope:RuntimeScope,actor:Principal,teamId:string){
 if(!(await this.access(scope,actor)).read)throw new HttpError(403,'team_invite_denied');
 const project={tenantId:scope.tenantId,projectId:scope.projectId},team=await this.teams.findOne({...project,id:{$eq:teamId}},transactionOptions());
 if(!team)throw new HttpError(404,'team_not_found');
 if(['owner','admin'].includes(actor.role))return team;
 if(actor.role!=='editor'||!team.members.includes(actor.userId))throw new HttpError(403,'team_invite_denied');
 const a=await this.assignments.findOne({...project,teamId,userId:actor.userId},transactionOptions()),role=a?await this.roles.findOne({...project,teamId,id:a.roleId,status:{$ne:'archived'}},transactionOptions()):null;
 if(role?.rules.deny.includes('invite')||team.owner!==actor.userId&&!role?.rules.allow.includes('invite'))throw new HttpError(403,'team_invite_denied');
 return team;
 }
 async invite(scope:RuntimeScope,actor:Principal,raw:unknown,repos:Repositories){
 if(!transactionOptions().session||!jsonObject(raw)||!slug(raw.teamId)||!validName(raw.recipient)||typeof raw.ttlHours!=='number'||!Number.isSafeInteger(raw.ttlHours)||raw.ttlHours<1||raw.ttlHours>168)throw new HttpError(400,'invalid_team_invite');
 const team=await this.invitationAuthority(scope,actor,raw.teamId),recipient=(await repos.identity.members(scope.tenantId)).find(m=>m.userId===raw.recipient&&m.active);
 if(!recipient||team.members.includes(recipient.userId))throw new HttpError(409,'team_invite_recipient_unavailable');
 if(!(await this.access(scope,{tenantId:scope.tenantId,userId:recipient.userId,email:recipient.email,role:recipient.role,sessionId:'team-invite'})).read)throw new HttpError(403,'team_invite_recipient_unscoped');
 if(!(await this.teams.updateOne({tenantId:scope.tenantId,projectId:scope.projectId,id:team.id,revision:team.revision},{$inc:{revision:1}},transactionOptions())).modifiedCount)throw new HttpError(409,'team_revision_conflict');
 if(await this.invitations.findOne({...scope,teamId:team.id,recipient:recipient.userId,state:'pending',expiresAt:{$gt:Date.now()}},transactionOptions()))throw new HttpError(409,'team_invite_exists');
 if(await this.invitations.countDocuments({...scope,teamId:team.id},transactionOptions())>=200)throw new HttpError(409,'team_invite_limit');
 const token=randomBytes(32).toString('base64url'),row:Invitation={...scope,teamId:team.id,id:randomUUID(),recipient:recipient.userId,issuer:actor.userId,digest:inviteDigest(token),state:'pending',expiresAt:Date.now()+raw.ttlHours*3600000,revision:1};
 await this.invitations.insertOne(row,transactionOptions());return {id:row.id,teamId:row.teamId,recipient:row.recipient,expiresAt:row.expiresAt,revision:1,token};
 }
 async decideInvite(scope:RuntimeScope,actor:Principal,raw:unknown){
 if(!transactionOptions().session||!jsonObject(raw)||!validName(raw.id)||typeof raw.token!=='string'||! /^[A-Za-z0-9_-]{43}$/.test(raw.token)||!['accept','reject'].includes(String(raw.decision)))throw new HttpError(400,'invalid_team_invite');
 if(!(await this.access(scope,actor)).read)throw new HttpError(403,'team_invite_denied');
 const filter={...scope,id:{$eq:raw.id},recipient:actor.userId,digest:inviteDigest(raw.token),state:'pending' as const,expiresAt:{$gt:Date.now()}},invite=await this.invitations.findOne(filter,transactionOptions());
 if(!invite)throw new HttpError(409,'team_invite_unavailable');
 if(raw.decision==='accept'){
 const project={tenantId:scope.tenantId,projectId:scope.projectId},team=await this.teams.findOne({...project,id:invite.teamId},transactionOptions());
 if(!team||team.members.length>=50||team.members.includes(actor.userId))throw new HttpError(409,'team_membership_conflict');
 if(!(await this.teams.updateOne({...project,id:team.id,revision:team.revision},{$addToSet:{members:actor.userId},$inc:{revision:1}},transactionOptions())).modifiedCount)throw new HttpError(409,'team_revision_conflict');
 }
 const state=raw.decision==='accept'?'accepted' as const:'rejected' as const;
 if(!(await this.invitations.updateOne({...filter,revision:invite.revision},{$set:{state},$inc:{revision:1}},transactionOptions())).modifiedCount)throw new HttpError(409,'team_invite_unavailable');
 return {id:invite.id,state,teamId:invite.teamId};
 }
 async revokeInvite(scope:RuntimeScope,actor:Principal,raw:unknown){
 if(!transactionOptions().session||!jsonObject(raw)||!validName(raw.id)||typeof raw.revision!=='number'||!Number.isSafeInteger(raw.revision))throw new HttpError(400,'invalid_team_invite');
 const filter={...scope,id:{$eq:raw.id},state:'pending' as const,revision:raw.revision},row=await this.invitations.findOne(filter,transactionOptions());
 if(!row)throw new HttpError(409,'team_invite_unavailable');await this.invitationAuthority(scope,actor,row.teamId);
 if(!['owner','admin'].includes(actor.role)&&row.issuer!==actor.userId)throw new HttpError(403,'team_invite_denied');
 if(!(await this.invitations.updateOne(filter,{$set:{state:'revoked'},$inc:{revision:1}},transactionOptions())).modifiedCount)throw new HttpError(409,'team_invite_unavailable');
 return {id:row.id,state:'revoked'};
 }
 async listInvites(scope:RuntimeScope,actor:Principal){
 if(!(await this.access(scope,actor)).read)throw new HttpError(403,'team_invite_denied');
 return this.invitations.find({...scope,...(['owner','admin'].includes(actor.role)?{}:{$or:[{recipient:actor.userId},{issuer:actor.userId}]})},{...transactionOptions(),projection:{_id:0,tenantId:0,digest:0}}).sort({expiresAt:-1,id:1}).limit(200).toArray();
 }
 async transfer(scope:RuntimeScope,actor:Principal,raw:unknown,repos:Repositories){
 admin(actor);if(!jsonObject(raw)||!slug(raw.teamId)||!validName(raw.target))throw new HttpError(400,'invalid_team_transfer');
 const project={tenantId:scope.tenantId,projectId:scope.projectId},team=await this.teams.findOne({...project,id:{$eq:raw.teamId},members:{$eq:raw.target}},transactionOptions());if(!team||team.owner!==actor.userId||team.owner===raw.target)throw new HttpError(409,'team_transfer_denied');await this.active(repos,scope.tenantId,raw.target);
 if(await this.transfers.countDocuments(project,transactionOptions())>=100)throw new HttpError(409,'team_transfer_limit');
 const row:Transfer={...project,teamId:team.id,id:randomUUID(),requester:actor.userId,target:raw.target,expectedRevision:team.revision,state:'pending',expiresAt:Date.now()+86400000};await this.transfers.insertOne(row,transactionOptions());return present(row);
 }
 async approveTransfer(scope:RuntimeScope,actor:Principal,id:string,repos:Repositories){
 admin(actor);const project={tenantId:scope.tenantId,projectId:scope.projectId},filter={...project,id:{$eq:id},state:'pending' as const,expiresAt:{$gt:Date.now()}},row=await this.transfers.findOne(filter,transactionOptions());if(!row||row.requester===actor.userId)throw new HttpError(409,'team_transfer_review_required');await this.active(repos,scope.tenantId,row.target);
 const r=await this.teams.updateOne({...project,id:row.teamId,revision:row.expectedRevision,owner:row.requester,members:row.target},{$set:{owner:row.target},$inc:{revision:1}},transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'team_revision_conflict');await this.transfers.updateOne(filter,{$set:{state:'approved'}},transactionOptions());return {id,state:'approved'};
 }
 async grant(scope:RuntimeScope,actor:Principal,raw:unknown,repos:Repositories){
 admin(actor);if(!jsonObject(raw)||!validName(raw.userId)||(raw.permission!=='read'&&raw.permission!=='write')||typeof raw.ttlHours!=='number'||!Number.isSafeInteger(raw.ttlHours)||raw.ttlHours<1||raw.ttlHours>168)throw new HttpError(400,'invalid_project_grant');
 await this.active(repos,scope.tenantId,raw.userId);if(await this.grants.countDocuments(scope,transactionOptions())>=200)throw new HttpError(409,'project_grant_limit');
 const row:Grant={...scope,id:randomUUID(),userId:raw.userId,permission:raw.permission,expiresAt:Date.now()+raw.ttlHours*3600000,revision:1,issuedBy:actor.userId};await this.grants.insertOne(row,transactionOptions());return present(row);
 }
 async revoke(scope:RuntimeScope,actor:Principal,id:string,revision:number){admin(actor);const r=await this.grants.updateOne({...scope,id:{$eq:id},revision,revokedAt:{$exists:false}},{$set:{revokedAt:Date.now()},$inc:{revision:1}},transactionOptions());if(!r.modifiedCount)throw new HttpError(409,'project_grant_revision_conflict');return {id,revoked:true};}
 /** Team role rules restrict existing environment grants; they never silently grant access to other environments. */
 async access(scope:RuntimeScope,actor:Principal){
 if(actor.tenantId!==scope.tenantId)throw new HttpError(403,'forbidden');
 if(['owner','admin'].includes(actor.role))return {read:true,write:true,admin:true};
 const grants=await this.grants.find({...scope,userId:actor.userId,expiresAt:{$gt:Date.now()},revokedAt:{$exists:false}},transactionOptions()).limit(201).toArray();
 if(grants.length>200)throw new HttpError(409,'project_grant_limit');
 if(!grants.length)return {read:false,write:false,admin:false};
 const project={tenantId:scope.tenantId,projectId:scope.projectId},assignments=await this.assignments.find({...project,userId:actor.userId},transactionOptions()).limit(101).toArray();
 if(assignments.length>100)throw new HttpError(409,'team_assignment_limit');
 for(const a of assignments){
  const team=await this.teams.findOne({...project,id:a.teamId,members:actor.userId},transactionOptions());
  if(!team)continue;
  const role=await this.roles.findOne({...project,teamId:a.teamId,id:a.roleId,status:{$ne:'archived'}},transactionOptions());
  if(role?.rules.deny.includes('read'))return {read:false,write:false,admin:false};
 }
 return {read:true,write:actor.role==='editor'&&grants.some(g=>g.permission==='write'),admin:false};
 }
}
