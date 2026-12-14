import type { RequestHandler } from 'express';
import type { Pool } from 'pg';
import { can, type Actor } from './foundation-policy.js';
import {mergeGrants} from '../../../../../src/closure-rules.cjs';

import type { IdentityVerifier,Identity } from './foundation-identity.js';
export function membershipAuth(pool:Pool,verify:IdentityVerifier):RequestHandler {
  return async(req,res,next)=>{
    const token=req.header('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    let claims:Identity;
    try {
      if(!token)throw Error('missing');
      claims=await verify(token);
    } catch {res.status(401).json({error:'unauthorized'});return;}
    try {
      const {rows}=await pool.query('SELECT u.id,u.role,u.organization_id,o.enabled_domains,o.plan_key FROM users u JOIN organizations o ON o.id=u.organization_id WHERE u.id=$1 AND NOT u.disabled',[claims.sub]);
      if(rows.length!==1||!['admin','editor','viewer'].includes(rows[0].role)){res.status(403).json({error:'membership_required'});return;}
      const org=String(rows[0].organization_id);
      if(claims.org!==undefined?claims.org!==org:!claims.memberships?.includes(org)){res.status(403).json({error:'membership_required'});return;}
      const grants=await pool.query('SELECT domain,access FROM siza_domain_grants WHERE organization_id=$1 AND user_id=$2',[org,claims.sub]);
      if(!Array.isArray(rows[0].enabled_domains)||rows[0].enabled_domains.some((d:unknown)=>typeof d!=='string')){res.status(403).json({error:'entitlements_unavailable'});return;}
      const teams=await pool.query('SELECT t.grants FROM siza_workspace_teams t JOIN siza_workspace_team_members m ON m.organization_id=t.organization_id AND m.team_id=t.id WHERE m.organization_id=$1 AND m.user_id=$2',[org,claims.sub]);
      const actor:Actor={sub:claims.sub,org,role:rows[0].role,enabledDomains:rows[0].enabled_domains,planKey:rows[0].plan_key,grants:mergeGrants(Object.fromEntries(grants.rows.map(g=>[g.domain,g.access])),teams.rows.map(t=>t.grants))};
      res.locals.actor=actor;
      next();
    } catch {res.status(503).json({error:'identity_unavailable'});}
  };
}
export function requireDomain(domain:string,action:'read'|'write'):RequestHandler {
  return (_req,res,next)=>{
    if(!can(res.locals.actor as Actor,domain,action)){res.status(403).json({error:'forbidden'});return;}
    next();
  };
}
