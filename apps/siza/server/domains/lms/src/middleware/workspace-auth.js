// Central authority checks the live identity and tenant membership.
export async function workspaceAuth(req,res,next){
 const token=req.get('authorization');
 if(!token||!/^Bearer \S+$/.test(token))return res.status(401).json({message:'Connect your Siza workspace'});
 try{
  const response=await fetch('http://127.0.0.1:5108/api/me',{headers:{authorization:token},signal:AbortSignal.timeout(4000),redirect:'error'});
  if(!response.ok)return res.status(response.status===401?401:response.status===403?403:503).json({message:'Workspace membership unavailable'});
  const actor=await response.json();
  const grant=actor.grants?.lms;
  if(!actor.sub||!actor.org||!['admin','editor','viewer'].includes(actor.role)||actor.role!=='admin'&&!['read','write'].includes(grant))return res.status(403).json({message:'LMS access denied'});
  req.workspaceActor=actor;
  req.user={_id:actor.sub,role:actor.role==='admin'||actor.role==='editor'&&grant==='write'?'admin':'student',name:actor.sub};
  return next();
 }catch{return res.status(503).json({message:'Workspace identity unavailable'});}
}
export function workspaceAuthor(req,res,next){
 if(req.user?.role!=='admin')return res.status(403).json({message:'Course author permission required'});
 return next();
}
