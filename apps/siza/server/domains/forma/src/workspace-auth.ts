import type { RequestHandler } from 'express';
import mongoose from 'mongoose';
import Form from './models/Form';
// Fixed loopback authority verifies JWT and database membership.
export function requireForms(action:'read'|'write'):RequestHandler{
  return async(req,res,next)=>{
    const token=req.header('authorization');
    if(!token||!/^Bearer \S+$/.test(token)){res.status(401).json({error:'unauthorized'});return;}
    try{
      const response=await fetch('http://127.0.0.1:5108/api/me',{headers:{Authorization:token},signal:AbortSignal.timeout(3000),redirect:'error'});
      if(!response.ok){res.status(response.status===401?401:response.status===403?403:503).json({error:'identity_unavailable_or_denied'});return;}
      const actor=await response.json() as {org?:string;role?:string;grants?:Record<string,string>};
      if(typeof actor.org!=='string'||!(/^[0-9a-f-]{36}$/i.test(actor.org))){res.status(403).json({error:'forbidden'});return;}
      const grant=actor.grants?.forms;
      const allowed=actor.role==='admin'||((actor.role==='editor'||actor.role==='viewer')&&(action==='read'?(grant==='read'||grant==='write'):actor.role==='editor'&&grant==='write'));
      if(!allowed){res.status(403).json({error:'forbidden'});return;}
      res.locals.organizationId=actor.org;next();
    }catch{res.status(503).json({error:'identity_unavailable'});}
  };
}
export async function ownsForm(id:string,org:string){
  return mongoose.isValidObjectId(id)&&Boolean(await Form.exists({_id:id,organizationId:org}));
}
