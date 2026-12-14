import {Router} from 'express';
import {validName,jsonObject} from '../../../shared/validation.ts';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {validSlug} from './publishing.ts';
export function publishingRouter(repos:Repositories){
 const router=Router();
 router.get('/assets',asyncRoute(async(_req,res)=>res.json({items:await repos.publishing.listAssets(principal(res).tenantId)})));
 router.get('/assets/:id',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.json(await repos.publishing.asset(principal(res).tenantId,req.params.id));}));
 router.post('/assets',requirePermission('write'),asyncRoute(async(req,res)=>{
  const {fileId,public:isPublic}=req.body??{};if(!validName(fileId)||typeof isPublic!=='boolean')throw new HttpError(400,'invalid_asset');const actor=principal(res);
  res.status(201).json(await repos.transaction(async()=>{const item=await repos.publishing.registerAsset(actor,repos,fileId,isPublic);await repos.identity.record(actor,'siza.asset.register',item.id);return item;}));
 }));
 router.post('/assets/:id/remove',requirePermission('write'),asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.publishing.removeAsset(actor,req.params.id,repos);await repos.identity.record(actor,'siza.asset.remove',req.params.id);return result;}));}));
 router.get('/sites',asyncRoute(async(_req,res)=>res.json({items:await repos.publishing.listSites(principal(res).tenantId)})));
 router.get('/sites/:slug/history',asyncRoute(async(req,res)=>{if(!validSlug(req.params.slug))throw new HttpError(400,'invalid_slug');res.json({items:await repos.publishing.history(principal(res).tenantId,req.params.slug)});}));
 router.post('/sites/:slug/deploy',requirePermission('write'),asyncRoute(async(req,res)=>{
  const {revision,pages}=req.body??{};if(!validSlug(req.params.slug)||!Number.isSafeInteger(revision)||revision<0||!Array.isArray(pages)||pages.length<1||pages.length>20||!pages.every(p=>jsonObject(p)&&validSlug(p.slug)&&validName(p.recordId)&&typeof p.revision==='number'&&Number.isSafeInteger(p.revision)&&p.revision>0)||new Set(pages.map(p=>p.slug)).size!==pages.length)throw new HttpError(400,'invalid_site');
  const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{const result=await repos.publishing.deploy(actor,repos,req.params.slug,revision,pages.map(p=>({slug:String(p.slug),recordId:String(p.recordId),revision:Number(p.revision)})));await repos.identity.record(actor,'siza.site.deploy',result.id);return result;}));
 }));
 router.post('/sites/:slug/activate',requirePermission('write'),asyncRoute(async(req,res)=>{
  const {revision,id}=req.body??{};if(!validSlug(req.params.slug)||!Number.isSafeInteger(revision)||revision<1||(id!==null&&!validName(id)))throw new HttpError(400,'invalid_site');
  const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.publishing.activate(actor,req.params.slug,id,revision);await repos.identity.record(actor,'siza.site.activate',req.params.slug);return result;}));
 }));
 return router;
}
