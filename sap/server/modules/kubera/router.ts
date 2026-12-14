import {Router} from 'express';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {validName} from '../../../shared/validation.ts';
import {orderInput} from './orders.ts';
import {productInput} from './products.ts';
export function kuberaRouter(repos:Repositories){
 const r=Router();r.use(requirePermission('members'));
 r.get('/products',asyncRoute(async(_req,res)=>res.json({items:await repos.kuberaProducts.list(principal(res).tenantId)})));
 r.post('/products',asyncRoute(async(req,res)=>{const input=productInput(req.body);if(!input)throw new HttpError(400,'invalid_product');const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{const item=await repos.kuberaProducts.create(actor.tenantId,input);await repos.identity.record(actor,'kubera.product.create',item.id);return item;}));}));
 r.get('/products/:id/history',asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_product');res.json({items:await repos.kuberaProducts.history(principal(res).tenantId,req.params.id)});}));
 r.post('/products/:id/update',asyncRoute(async(req,res)=>{const input=productInput(req.body),{active,expectedRevision}=req.body??{};if(!input||!validName(req.params.id)||typeof active!=='boolean'||!Number.isSafeInteger(expectedRevision)||expectedRevision<1)throw new HttpError(400,'invalid_product');const actor=principal(res);res.json(await repos.transaction(async()=>{const row=await repos.kuberaProducts.update(actor.tenantId,req.params.id,input,active,expectedRevision);await repos.identity.record(actor,'kubera.product.update',row.id);return row;}));}));
 r.get('/orders',asyncRoute(async(_req,res)=>res.json({items:await repos.kuberaOrders.list(principal(res).tenantId)})));
 r.get('/invoices',asyncRoute(async(_req,res)=>res.json({items:await repos.kuberaOrders.listInvoices(principal(res).tenantId)})));
 r.post('/orders',asyncRoute(async(req,res)=>{const input=orderInput(req.body);if(!input)throw new HttpError(400,'invalid_order');const result=await repos.kuberaOrders.create(principal(res),input,repos.transaction,repos.identity);res.status(result.replayed?200:201).json(result);}));
 r.get('/commerce',asyncRoute(async(_req,res)=>res.set('Cache-Control','no-store').json(await repos.commerce.inventory(principal(res).tenantId))));
 r.post('/commerce/:action',asyncRoute(async(req,res)=>{const actor=principal(res),raw=req.body,action=req.params.action,o=repos.commerce;if(action==='reconcile'){res.json(await o.reconcile(actor.tenantId,repos));return;}if(action==='verify-license'){res.json(await o.verify(actor.tenantId,raw?.token));return;}
 const result=await repos.transaction(async()=>{let row:unknown;
 if(action==='project-binding')row=await o.bindings.save(actor,raw,repos);
 else if(action==='settle'&&validName(raw?.orderId))row=await o.settle(actor,raw.orderId,repos);
 else if(action==='webhook'){const key=process.env.SAP_KUBERA_SIMULATION_WEBHOOK_KEY;if(!key)throw new HttpError(503,'simulation_webhook_unconfigured');row=await o.webhook(actor,raw,key,repos);}
 else if(action==='license')row=await o.issueLicense(actor,raw);
 else if(action==='revoke-license'&&validName(raw?.id))row=await o.revoke(actor,raw.id);
 else if(action==='affiliate')row=await o.affiliate(actor,raw);
 else if(action==='subscription')row=await o.subscription(actor,raw,repos);
 else if(action==='cancel-subscription')row=await o.cancel(actor,raw);
 else if(action==='usage')row=await o.recordUsage(actor,raw);
 else if(action==='bill'&&validName(raw?.id))row=await o.bill(actor,raw.id,repos);
 else throw new HttpError(400,'invalid_commerce_action');
 await repos.identity.record(actor,'kubera.commerce.'+action,action);return row;});res.set('Cache-Control','no-store').json(result);}));
 return r;
}
