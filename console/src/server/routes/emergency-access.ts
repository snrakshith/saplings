import { Router } from 'express';
import type { ManagedGrants } from '../managed-grants.js';
import type { browserAuthentication } from '../browser-auth.js';
import { currentOperator } from '../middleware/access.js';
import { InputError, object } from '../input.js';
export function emergencyAccessRoutes(grants:ManagedGrants,browser?:ReturnType<typeof browserAuthentication>,approvers:readonly string[]=[]){
  if(!Array.isArray(approvers)||approvers.length>100||approvers.some(a=>typeof a!=='string'||!/^sso:[a-z0-9-]{1,40}$/.test(a)))throw Error('Invalid emergency approver configuration');
  const router=Router(),path='/emergency-access';
  router.get(path,async(req,res)=>{const actor=currentOperator(res);if(!approvers.length||!actor.id.startsWith('sso:')||req.get('authorization')||!await browser?.freshMfa(req))throw new InputError('Emergency access requires configured fresh MFA.',403);res.json(grants.emergencyList(actor,approvers));});
  router.post(path,async(req,res)=>{
    const actor=currentOperator(res),input=object(req.body);
    if(!approvers.length||!actor.id.startsWith('sso:')||req.get('authorization')||!await browser?.freshMfa(req))throw new InputError('Emergency access requires configured fresh MFA.',403);
    if(input.action==='request'&&Object.keys(input).length===4&&typeof input.project==='string'&&typeof input.environment==='string'&&typeof input.reason==='string'){res.status(201).json(grants.requestEmergency(actor,input.project,input.environment,input.reason));return;}
    if(Object.keys(input).length!==2||typeof input.id!=='string'||!(/^[a-f0-9-]{36}$/).test(input.id))throw new InputError('Invalid emergency request.');
    if(input.action==='approve'){res.json(grants.approveEmergency(actor,input.id,approvers));return;}
    if(input.action==='redeem'){res.json(grants.redeemEmergency(actor,input.id));return;}
    if(input.action==='revoke'){res.json(grants.revokeEmergency(actor,input.id,approvers));return;}
    throw new InputError('Invalid emergency action.');
  });
  return router;
}
