import {Router} from 'express';
import {generateTemplate} from './templates/generate.ts';
import {templatePreflight} from './templates/source-preflight.ts';
import {driftPreview} from './infrastructure/drift-preview.ts';
import {listTemplates,templateRequest} from './templates.ts';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {projectInput,componentInput} from './catalog.ts';
const slug=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
const cursor=(v:unknown)=>{if(v===undefined)return '';if(!slug(v))throw new HttpError(400,'invalid_cursor');return v;};
const revision=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function podiumRouter(repos:Repositories){
 const router=Router();
 router.get('/templates',requirePermission('read'),asyncRoute(async(req,res)=>{res.json({items:listTemplates(req.query.q)});}));
 router.post('/templates/:id/validate',requirePermission('read'),asyncRoute(async(req,res)=>{res.json(templateRequest(req.params.id,req.body));}));
 router.get('/templates/:id/preflight',requirePermission('read'),asyncRoute(async(req,res)=>{res.json(templatePreflight(req.params.id));}));
 router.post('/infrastructure/drift-preview',requirePermission('members'),asyncRoute(async(req,res)=>{res.json(driftPreview(req.body));}));
 router.post('/templates/:id/generate',requirePermission('members'),asyncRoute(async(req,res)=>{const {archive,...receipt}=generateTemplate(req.params.id,req.body);res.set('Cache-Control','no-store').json({...receipt,archiveBase64:archive.toString('base64')});}));
 router.get('/provisioning/mock',requirePermission('members'),asyncRoute(async(_req,res)=>{res.json({items:await repos.podiumProvisioning.list(principal(res).tenantId)});}));
 router.post('/provisioning/mock',requirePermission('members'),asyncRoute(async(req,res)=>{const result=await repos.podiumProvisioning.execute(principal(res),req.body,repos);res.status(result.replayed?200:201).json(result);}));
 router.get('/projects',requirePermission('members'),asyncRoute(async(req,res)=>res.json(await repos.podiumCatalog.list(principal(res).tenantId,cursor(req.query.after)))));
 router.post('/projects',requirePermission('members'),asyncRoute(async(req,res)=>{const input=projectInput(req.body),expected=req.body?.expectedRevision;if(!input||!revision(expected))throw new HttpError(400,'invalid_project');const actor=principal(res);res.status(expected===0?201:200).json(await repos.transaction(async()=>{const item=await repos.podiumCatalog.saveProject(actor.tenantId,input,expected);await repos.identity.record(actor,'podium.project.save',item.id);return item;}));}));
 router.get('/projects/:id/components',requirePermission('members'),asyncRoute(async(req,res)=>{if(!slug(req.params.id))throw new HttpError(400,'invalid_project');res.json(await repos.podiumCatalog.listComponents(principal(res).tenantId,req.params.id,cursor(req.query.after)));}));
 router.post('/projects/:id/components',requirePermission('members'),asyncRoute(async(req,res)=>{const input=componentInput(req.body),expected=req.body?.expectedRevision;if(!slug(req.params.id)||!input||!revision(expected))throw new HttpError(400,'invalid_component');const actor=principal(res);res.status(expected===0?201:200).json(await repos.transaction(async()=>{const item=await repos.podiumCatalog.saveComponent(actor.tenantId,req.params.id,input,expected);await repos.identity.record(actor,'podium.component.save',req.params.id+':'+item.id);return item;}));}));
 router.get('/directory',requirePermission('members'),asyncRoute(async(req,res)=>{const {q,kind,projectId}=req.query;if(typeof q!=='string'||!q.trim()||q.length>100||(kind!=='project'&&kind!=='component')||(kind==='component'&&!slug(projectId)))throw new HttpError(400,'invalid_search');res.json(await repos.podiumCatalog.search(principal(res).tenantId,q.trim(),kind,typeof projectId==='string'?projectId:undefined,cursor(req.query.after)));}));
 return router;
}
