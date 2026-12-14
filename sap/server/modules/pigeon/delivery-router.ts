import {Router} from 'express';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import {validName} from '../../../shared/validation.ts';
import type {Repositories} from '../../db/contracts.ts';
export function pigeonDeliveryRouter(repos:Repositories){const r=Router();r.use(requirePermission('members'));
 r.get('/',asyncRoute(async(_req,res)=>res.json(await repos.notificationDelivery.inventory(principal(res).tenantId))));
 r.get('/receipts/:id',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.set('Cache-Control','no-store').json(await repos.notificationDelivery.verifyReceipt(principal(res),req.params.id));}));
 r.post('/:action',asyncRoute(async(req,res)=>{const actor=principal(res),action=req.params.action;const value=await repos.transaction(async()=>{let row:unknown;if(action==='service')row=await repos.notificationDelivery.service(actor,req.body);else if(action==='provider')row=await repos.notificationDelivery.provider(actor,req.body);else if((action==='cancel'||action==='retry')&&validName(req.body?.id))row=await repos.notificationDelivery.transition(actor,req.body.id,action);else if(action==='enqueue'&&validName(req.body?.serviceId))row=await repos.notificationDelivery.enqueue(actor.tenantId,req.body.serviceId,req.body,repos);else throw new HttpError(400,'invalid_notification_action');await repos.identity.record(actor,'pigeon.delivery.'+action,action);return row;});res.set('Cache-Control','no-store').json(value);}));
 return r;}
export function pigeonSdkRouter(repos:Repositories){const r=Router();r.post('/enqueue',asyncRoute(async(req,res)=>{const auth=req.get('authorization')??'';if(!auth.startsWith('Bearer '))throw new HttpError(401,'invalid_service_key');const value=await repos.transaction(async()=>{const key=await repos.notificationDelivery.resolve(auth.slice(7));if(!key||!(await repos.identity.tenantStatus(key.tenantId)).active)throw new HttpError(401,'invalid_service_key');return repos.notificationDelivery.enqueue(key.tenantId,key.id,req.body,repos);});res.status(202).json(value);}));return r;}
