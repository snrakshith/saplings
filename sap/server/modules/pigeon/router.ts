import {pigeonDeliveryRouter} from './delivery-router.ts';
import {Router} from 'express';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {validName} from '../../../shared/validation.ts';
import {templateInput} from './templates.ts';
export function pigeonRouter(repos:Repositories){
 const r=Router();r.use(requirePermission('members'));
 r.use('/delivery',pigeonDeliveryRouter(repos));
 r.get('/templates',asyncRoute(async(_req,res)=>res.json({items:await repos.pigeonTemplates.list(principal(res).tenantId)})));
 r.post('/templates',asyncRoute(async(req,res)=>{const input=templateInput(req.body),expected=req.body?.expectedVersion;if(!input||!Number.isSafeInteger(expected)||expected<0)throw new HttpError(400,'invalid_template');const actor=principal(res);res.json(await repos.transaction(async()=>{const item=await repos.pigeonTemplates.save(actor.tenantId,input,expected);await repos.identity.record(actor,'pigeon.template.save',item.id);return item;}));}));
 r.post('/templates/preview',asyncRoute(async(req,res)=>{const {key,channel,variables={}}=req.body??{};if(typeof key!=='string'||!/^[a-z0-9_-]{1,100}$/.test(key)||(channel!=='email'&&channel!=='sms'))throw new HttpError(400,'invalid_template');res.json(await repos.pigeonTemplates.preview(principal(res).tenantId,key,channel,variables));}));
 r.get('/services/:id/templates',asyncRoute(async(req,res)=>{const actor=principal(res);if(!validName(req.params.id)||!await repos.notificationDelivery.services.findOne({tenantId:actor.tenantId,id:{$eq:req.params.id}}))throw new HttpError(404,'service_not_found');res.json({items:await repos.pigeonTemplates.serviceList(actor.tenantId,req.params.id)});}));
 r.post('/services/:id/templates/:action',asyncRoute(async(req,res)=>{const actor=principal(res),serviceId=req.params.id,action=req.params.action,raw=req.body??{};if(!validName(serviceId))throw new HttpError(400,'invalid_service');const value=await repos.transaction(async()=>{await repos.notificationDelivery.fence(actor.tenantId);if(!await repos.notificationDelivery.services.findOne({tenantId:actor.tenantId,id:{$eq:serviceId}}))throw new HttpError(404,'service_not_found');
 if(action==='preview'||action==='history'){if(!validName(raw.key)||!['email','sms'].includes(raw.channel))throw new HttpError(400,'invalid_template');return action==='preview'?repos.pigeonTemplates.previewService(actor.tenantId,serviceId,raw.key,raw.channel,raw.variables??{},false):repos.pigeonTemplates.serviceHistory(actor.tenantId,serviceId,raw.key,raw.channel);}
 const input=templateInput(raw);if(action!=='save'||!input||typeof raw.active!=='boolean'||!Number.isSafeInteger(raw.expectedVersion)||raw.expectedVersion<0||raw.sourceRevision!==undefined&&(!Number.isSafeInteger(raw.sourceRevision)||raw.sourceRevision<1))throw new HttpError(400,'invalid_template');const row=await repos.pigeonTemplates.serviceSave(actor.tenantId,serviceId,input,raw.expectedVersion,raw.active,raw.sourceRevision);await repos.identity.record(actor,'pigeon.service.template.save',row.id);return row;});res.json(value);}));
 return r;
}
