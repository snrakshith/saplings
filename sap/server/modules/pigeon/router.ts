import {pigeonDeliveryRouter} from './delivery-router.ts';
import {Router} from 'express';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {templateInput} from './templates.ts';
export function pigeonRouter(repos:Repositories){
 const r=Router();r.use(requirePermission('members'));
 r.use('/delivery',pigeonDeliveryRouter(repos));
 r.get('/templates',asyncRoute(async(_req,res)=>res.json({items:await repos.pigeonTemplates.list(principal(res).tenantId)})));
 r.post('/templates',asyncRoute(async(req,res)=>{const input=templateInput(req.body),expected=req.body?.expectedVersion;if(!input||!Number.isSafeInteger(expected)||expected<0)throw new HttpError(400,'invalid_template');const actor=principal(res);res.json(await repos.transaction(async()=>{const item=await repos.pigeonTemplates.save(actor.tenantId,input,expected);await repos.identity.record(actor,'pigeon.template.save',item.id);return item;}));}));
 r.post('/templates/preview',asyncRoute(async(req,res)=>{const {key,channel,variables={}}=req.body??{};if(typeof key!=='string'||!/^[a-z0-9_-]{1,100}$/.test(key)||(channel!=='email'&&channel!=='sms'))throw new HttpError(400,'invalid_template');res.json(await repos.pigeonTemplates.preview(principal(res).tenantId,key,channel,variables));}));
 return r;
}
