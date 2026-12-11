import type {RequestHandler} from 'express';
import mongoose from 'mongoose';
import Form from './models/Form';
import {resolveWorkspaceActor,WorkspaceIdentityError} from '../../../src/workspace-identity.cjs';
export function requireForms(action:'read'|'write'):RequestHandler{
 return async(req,res,next)=>{
  try{const actor=await resolveWorkspaceActor(req.header('authorization'),'forms',action);res.locals.organizationId=actor.org;res.locals.actorId=actor.sub;res.locals.workspaceActor=actor;next();}
  catch(error){res.status(error instanceof WorkspaceIdentityError?error.status:503).json({error:'identity_unavailable_or_denied'});}
 };
}
export async function ownsForm(id:string,org:string){
 return mongoose.isValidObjectId(id)&&Boolean(await Form.exists({_id:id,organizationId:org,archived:{$ne:true}}));
}
