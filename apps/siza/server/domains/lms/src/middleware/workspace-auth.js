import {resolveWorkspaceActor,mayAccess,WorkspaceIdentityError} from '../../../../src/workspace-identity.cjs';
export async function workspaceAuth(req,res,next){
 try{
  const actor=await resolveWorkspaceActor(req.get('authorization'),'lms','read');
  req.workspaceActor=actor;
  req.user={_id:actor.sub,role:mayAccess(actor,'lms','write')?'admin':'student',name:actor.sub,workspaceRole:actor.role};
  next();
 }catch(error){return res.status(error instanceof WorkspaceIdentityError?error.status:503).json({message:'Workspace identity unavailable or denied'});}
}
export function workspaceAuthor(req,res,next){
 if(!mayAccess(req.workspaceActor,'lms','write'))return res.status(403).json({message:'Course author permission required'});
 next();
}
