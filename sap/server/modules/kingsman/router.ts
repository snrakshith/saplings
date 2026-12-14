import {Router} from 'express';
import type {Repositories} from '../../db/contracts.ts';
import {asyncRoute} from '../../app/errors.ts';
import {principal} from '../../identity/router.ts';
// Same tenant and session authority as /identity, not a new identity provider.
export function kingsmanRouter(repos:Repositories){
 const router=Router();
 router.get('/workspace',asyncRoute(async(_req,res)=>{
  const actor=principal(res);
  res.json({tenant:await repos.identity.tenantStatus(actor.tenantId),principal:actor});
 }));
 return router;
}
