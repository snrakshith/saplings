import type {RequestHandler} from 'express';
import {principal} from '../../identity/router.ts';
import type {Repositories} from '../../db/contracts.ts';
import {HttpError} from '../../app/errors.ts';
import {canWorkspace,workspaceCapability} from '../../../shared/workspace-access.ts';
import type {WorkspaceCapability} from '../../../shared/workspace-access.ts';
import type {Principal} from '../../../shared/identity.ts';
export async function requireWorkspace(repos:Repositories,actor:Principal,capability:WorkspaceCapability,action:'read'|'write'){
 if(!canWorkspace(actor,capability,action))throw new HttpError(403,'workspace_grant_required');
 await repos.business.entitlements.require(actor.tenantId,capability);
}
export const workspaceGuard=(repos:Repositories,area:'features'|'learning'|'learning-admin'|'publishing'):RequestHandler=>(req,res,next)=>{
 void (async()=>{
 const actor=principal(res),parts=decodeURIComponent(req.path).toLowerCase().split('/').filter(Boolean);
 const safeRead=req.method==='GET'||req.method==='HEAD';
 if(area==='features'){
  const cap=workspaceCapability(parts[0]);if(!cap)return;
  const learnerAction=req.method==='POST'&&parts.length===3&&(parts[0]==='lms'&&parts[2]==='learn'||parts[0]==='forma'&&parts[2]==='submit');
  const authorRead=safeRead&&parts.slice(1).some(p=>['editorial-report','templates','components','locales','models','history','reviews','stats','submissions','response-review','export','export-keyed','delivery'].includes(p));
  await requireWorkspace(repos,actor,cap,learnerAction||safeRead&&!authorRead?'read':'write');
 }else if(area==='learning-admin')await requireWorkspace(repos,actor,'LMS','write');
 else if(area==='learning'){
  const action=parts[1],learnerAction=req.method==='POST'&&((parts.length===2&&['navigation','enroll','attempt','certificate'].includes(action))||parts.length===4&&action==='certificate'&&parts[3]==='restart');
  const authorRead=safeRead&&['report','enrollment-requests'].includes(action);
  await requireWorkspace(repos,actor,'LMS',learnerAction||safeRead&&!authorRead?'read':'write');
 }else{
  const action=safeRead?'read':'write';
  if(parts[0]==='sites')await requireWorkspace(repos,actor,'WebBuilder',action);
  else if(parts[0]==='assets'){
   const allowed=await Promise.all((['CMS','WebBuilder'] as const).map(async cap=>canWorkspace(actor,cap,action)&&await repos.business.entitlements.enabled(actor.tenantId,cap)));
   if(!allowed.some(Boolean))throw new HttpError(403,'workspace_grant_required');
  }
 }
 })().then(()=>next(),next);
};
