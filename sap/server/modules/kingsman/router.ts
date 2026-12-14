import {Router} from 'express';
import type {Repositories} from '../../db/contracts.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import {principal,requirePermission} from '../../identity/router.ts';
// Same tenant and session authority as /identity, not a new identity provider.
export function kingsmanRouter(repos:Repositories){
 const router=Router();
 router.get('/workspace',asyncRoute(async(_req,res)=>{
  const actor=principal(res);
  res.json({tenant:await repos.identity.tenantStatus(actor.tenantId),principal:actor});
 }));
 router.get('/realms',requirePermission('members'),asyncRoute(async(_req,res)=>res.json({items:await repos.realmDirectory.list(principal(res))})));
 router.get('/realms/:id',requirePermission('members'),asyncRoute(async(req,res)=>res.json(await repos.realmDirectory.inventory(principal(res),req.params.id))));
 router.post('/realms',requirePermission('members'),asyncRoute(async(req,res)=>{const actor=principal(res);res.json(await repos.transaction(async()=>{const row=await repos.realmDirectory.realm(actor,req.body);await repos.identity.record(actor,'kingsman.realm.save',row.id);return row;}));}));
 router.post('/realms/:id/:action',requirePermission('members'),asyncRoute(async(req,res)=>{const actor=principal(res),action=req.params.action;res.json(await repos.transaction(async()=>{const row=action==='user'?await repos.realmDirectory.user(actor,req.params.id,req.body,repos):action==='group'?await repos.realmDirectory.group(actor,req.params.id,req.body):null;if(!row)throw new HttpError(400,'invalid_realm_action');await repos.identity.record(actor,'kingsman.realm.'+action,row.id);return row;}));}));
 return router;
}
