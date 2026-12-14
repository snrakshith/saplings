import {workspaceCapability} from '../../../shared/workspace-access.ts';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {validSlug} from './publishing.ts';
import { publicationBlocks, staticHtml } from '../../../shared/content.ts';
import { validName } from '../../../shared/validation.ts';
import { asyncRoute, HttpError } from '../../app/errors.ts';
import type { Repositories } from '../../db/contracts.ts';

export function publicSizaRouter(repos: Repositories): Router {
  const router = Router();
  const enabled=async(tenant:string,feature:string)=>{const cap=workspaceCapability(feature);if(cap&&!await repos.business.entitlements.enabled(tenant,cap))throw new HttpError(404,'publication_not_found');};
  router.use(rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));
  router.post('/vaulta/download',asyncRoute(async(req,res)=>{
    const token=req.body?.token;if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw new HttpError(404,'share_not_found');
    const file=await repos.vaulta.publicDownload(token,async tenant=>(await repos.identity.tenantStatus(tenant)).active);
    res.set('Cache-Control','no-store').json(file);
  }));
  router.get('/asset/:tenant/:id',asyncRoute(async(req,res)=>{
    if(!validName(req.params.tenant)||!validName(req.params.id)||!(await repos.identity.tenantStatus(req.params.tenant)).active)throw new HttpError(404,'asset_not_found');
    if(!await repos.business.entitlements.enabled(req.params.tenant,'CMS')&&!await repos.business.entitlements.enabled(req.params.tenant,'WebBuilder'))throw new HttpError(404,'asset_not_found');
    const item=await repos.publishing.asset(req.params.tenant,req.params.id,true);
    res.set('Cache-Control','no-store').type(item.mime).send(Buffer.from(item.base64,'base64'));
  }));
  router.get('/site/:tenant/:slug/:page',asyncRoute(async(req,res)=>{
    const {tenant,slug,page}=req.params;if(!validName(tenant)||!validSlug(slug)||!validSlug(page)||!(await repos.identity.tenantStatus(tenant)).active)throw new HttpError(404,'site_not_found');
    await enabled(tenant,'web-builder');
    res.set('Cache-Control','no-store').type('html').send(await repos.publishing.page(tenant,slug,page));
  }));
  router.get('/delivery/:tenant/:model',asyncRoute(async(req,res)=>{
    const {tenant,model}=req.params,{locale,fallbackLocale,translationKey,after}=req.query;
    if(!validName(tenant)||!validName(model)||![locale,fallbackLocale].every(x=>x===undefined||typeof x==='string'&&/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(x))||![translationKey,after].every(x=>x===undefined||validName(x))||!(await repos.identity.tenantStatus(tenant)).active)throw new HttpError(400,'invalid_delivery_query');
    await enabled(tenant,'cms');
    res.set('Cache-Control','no-store').json(await repos.siza.contentDelivery(tenant,model,locale as string|undefined,translationKey as string|undefined,fallbackLocale as string|undefined,after as string|undefined));
  }));
  router.get('/:tenant/:feature/:id', asyncRoute(async (req, res) => {
    const { tenant, feature, id } = req.params;
    if (!validName(tenant) || !validName(id) || (feature !== 'forma' && feature !== 'cms' && feature !== 'content-studio' && feature !== 'web-builder')) throw new HttpError(404, 'publication_not_found');
    if (!(await repos.identity.tenantStatus(tenant)).active) throw new HttpError(404, 'publication_not_found');
    await enabled(tenant,feature);
    const row = await repos.siza.publicRecord(tenant, feature, id);
    if(feature==='forma'&&((typeof row.data.opensAt==='string'&&Date.parse(row.data.opensAt)>Date.now())||(typeof row.data.closesAt==='string'&&Date.parse(row.data.closesAt)<=Date.now())))throw new HttpError(404,'publication_not_found');
    // Explicit projection; never expose tenant metadata, draft fields, author IDs or hidden form answers.
    const content = feature === 'forma' ? row.data.questions : feature === 'web-builder' || row.data.blocks !== undefined ? publicationBlocks(row.data) : row.data.body;
    res.set('Cache-Control', 'no-store').json({ name: row.name, feature, revision: row.revision, content, ...(feature==='forma'?{showProgressBar:row.data.showProgressBar===true,description:typeof row.data.description==='string'?row.data.description:''}:{}) });
  }));
  router.get('/:tenant/:feature/:id/html', asyncRoute(async (req,res) => {
    const {tenant,feature,id}=req.params;
    if (!validName(tenant) || !validName(id) || (feature !== 'cms' && feature !== 'content-studio' && feature !== 'web-builder') || !(await repos.identity.tenantStatus(tenant)).active) throw new HttpError(404,'publication_not_found');
    await enabled(tenant,feature);
    const row=await repos.siza.publicRecord(tenant,feature,id);
    res.set('Cache-Control','no-store').attachment(row.name+'.html').type('html').send(staticHtml(row.name,publicationBlocks(row.data),await repos.publishing.images(tenant,publicationBlocks(row.data),true)));
  }));
  router.post('/:tenant/forma/:id', asyncRoute(async (req, res) => {
    const { tenant, id } = req.params;
    const { answers, revision } = req.body ?? {};
    if (!validName(tenant) || !validName(id) || !Number.isSafeInteger(revision) || revision < 1 || !Array.isArray(answers) || answers.length > 200 || !answers.every(x => typeof x === 'string' && x.length <= 10000 || x&&typeof x==='object'&&!Array.isArray(x)&&typeof x.questionId==='string'&&x.questionId.length<=100&&Object.keys(x).every(k=>['questionId','value'].includes(k)))) throw new HttpError(400, 'invalid_answers');
    const actor = { tenantId: tenant, userId: 'anonymous', email: '', role: 'viewer' as const, sessionId: 'public' };
    const result = await repos.transaction(async () => {
      if (!(await repos.identity.tenantStatus(tenant)).active) throw new HttpError(404, 'publication_not_found');
      await enabled(tenant,'forma');
      const result = await repos.siza.submit(actor, id, answers, true, revision);
      await repos.identity.record(actor, 'siza.forma.public_submit', result.id);
      return result;
    });
    res.set('Cache-Control', 'no-store').status(201).json(result);
  }));
  return router;
}
