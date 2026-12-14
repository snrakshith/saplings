import {Router} from 'express';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {validName} from '../../../shared/validation.ts';
import {projectInput} from './projects.ts';
export function harborRouter(repos:Repositories){
 const r=Router();r.use(requirePermission('members'));
 r.get('/projects',asyncRoute(async(_req,res)=>res.json({items:await repos.harborProjects.list(principal(res).tenantId)})));
 r.post('/projects',asyncRoute(async(req,res)=>{const input=projectInput(req.body),{id,revision}=req.body??{};if(!input||(id!==undefined&&(!validName(id)||!Number.isSafeInteger(revision)||revision<1)))throw new HttpError(400,'invalid_project');const actor=principal(res);res.status(id?200:201).json(await repos.transaction(async()=>{const item=await repos.harborProjects.save(actor.tenantId,input,id,revision);await repos.identity.record(actor,'harbor.project.save',item.id);return item;}));}));
 return r;
}
