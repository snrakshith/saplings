// CMS editor access uses the same live membership authority as Content Studio.
export async function cmsWorkspaceAuth(req,res,next){
 const token=req.get('authorization');
 if(!token||!/^Bearer \S+$/.test(token))return res.status(401).json({error:'unauthorized'});
 try{
  const response=await fetch('http://127.0.0.1:5108/api/me',{headers:{authorization:token},signal:AbortSignal.timeout(4000),redirect:'error'});
  if(!response.ok)return res.status(response.status===401?401:response.status===403?403:503).json({error:'identity_unavailable_or_denied'});
  const actor=await response.json(),grant=actor.grants?.cms;
  const read=['GET','HEAD'].includes(req.method);
  if(!actor.org||!actor.sub||!['admin','editor','viewer'].includes(actor.role)||actor.role!=='admin'&&!(read?['read','write'].includes(grant):actor.role==='editor'&&grant==='write'))return res.status(403).json({error:'forbidden'});
  req.workspaceActor=actor;next();
 }catch{return res.status(503).json({error:'identity_unavailable'});}
}
