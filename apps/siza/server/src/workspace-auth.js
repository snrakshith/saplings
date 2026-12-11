import {resolveWorkspaceActor,WorkspaceIdentityError} from './workspace-identity.cjs';
export async function cmsWorkspaceAuth(req,res,next){
 try{req.workspaceActor=await resolveWorkspaceActor(req.get('authorization'),'cms',['GET','HEAD'].includes(req.method)?'read':'write');next();}
 catch(error){return res.status(error instanceof WorkspaceIdentityError?error.status:503).json({error:'identity_unavailable_or_denied'});}
}
