import type {WebsiteDomain,WebsiteDomainDispatch} from '@saplings/types/delivery';
import {InputError} from '../input.js';
const actions=new Set(['certificate','certificate-validation','distribution','dns','invalidation']);
const states=new Set(['claimed','completed','unknown']);
/** Read-only summary of scoped historical dispatch rows; never expose receipts or claim live health. */
export function domainDispatchInventory(domains:WebsiteDomain[],rows:readonly Record<string,unknown>[]):WebsiteDomain[]{
 const byDomain=new Map(domains.map(d=>[d.domain,[] as WebsiteDomainDispatch[]]));
 for(const r of rows){
  if(typeof r.domain!=='string'||!byDomain.has(r.domain))continue;
  const count=Number(r.count);
  if(typeof r.action!=='string'||!actions.has(r.action)||typeof r.state!=='string'||!states.has(r.state)||!Number.isSafeInteger(count)||count<1)throw new InputError('Invalid domain dispatch summary.',500);
  byDomain.get(r.domain)!.push({action:r.action as WebsiteDomainDispatch['action'],state:r.state as WebsiteDomainDispatch['state'],count});
 }
 return domains.map(d=>({...d,dispatch:byDomain.get(d.domain)!}));
}
