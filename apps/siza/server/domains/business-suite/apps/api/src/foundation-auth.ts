import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import type { Pool } from 'pg';
import { actorClaims, can, type Actor } from './foundation-policy.js';

export function membershipAuth(pool:Pool,secret:string,issuer:string,audience:string):RequestHandler {
  return async(req,res,next)=>{
    const token=req.header('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    let claims;
    try {
      if(!token)throw Error('missing');
      claims=actorClaims.parse(jwt.verify(token,secret,{algorithms:['HS256'],issuer,audience}));
    } catch {res.status(401).json({error:'unauthorized'});return;}
    try {
      const {rows}=await pool.query('SELECT u.id,u.role FROM users u JOIN organizations o ON o.id=u.organization_id WHERE u.id=$1 AND u.organization_id=$2',[claims.sub,claims.org]);
      if(rows.length!==1||!['admin','editor','viewer'].includes(rows[0].role)){res.status(403).json({error:'membership_required'});return;}
      const grants=await pool.query('SELECT domain,access FROM siza_domain_grants WHERE organization_id=$1 AND user_id=$2',[claims.org,claims.sub]);
      const actor:Actor={sub:claims.sub,org:claims.org,role:rows[0].role,grants:Object.fromEntries(grants.rows.map(g=>[g.domain,g.access]))};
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
