import {Router} from 'express';
import {principal,requirePermission} from '../../identity/router.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import type {Repositories} from '../../db/contracts.ts';
import {productInput} from './products.ts';
export function kuberaRouter(repos:Repositories){
 const r=Router();r.use(requirePermission('members'));
 r.get('/products',asyncRoute(async(_req,res)=>res.json({items:await repos.kuberaProducts.list(principal(res).tenantId)})));
 r.post('/products',asyncRoute(async(req,res)=>{const input=productInput(req.body);if(!input)throw new HttpError(400,'invalid_product');const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{const item=await repos.kuberaProducts.create(actor.tenantId,input);await repos.identity.record(actor,'kubera.product.create',item.id);return item;}));}));
 return r;
}
