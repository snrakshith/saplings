const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const roles=new Set(['admin','editor','viewer']);
const domains=new Set(['cms','forms','lms']);
const plainRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
function validMembership(actor){
 return plainRecord(actor)&&typeof actor.sub==='string'&&typeof actor.org==='string'&&UUID.test(actor.sub)&&UUID.test(actor.org)&&roles.has(actor.role)&&plainRecord(actor.grants)&&Object.values(actor.grants).every(value=>['read','write','none'].includes(value))&&(actor.enabledDomains===undefined||Array.isArray(actor.enabledDomains)&&actor.enabledDomains.every(value=>typeof value==='string'&&value.length>0&&value.length<=100));
}
class WorkspaceIdentityError extends Error {
 constructor(status){super('Workspace identity unavailable or denied');this.status=status;}
}
function mayAccess(actor,domain,action){
 if(!actor||!domains.has(domain)||!['read','write'].includes(action)||!roles.has(actor.role))return false;
 if(actor.enabledDomains!==undefined&&(!Array.isArray(actor.enabledDomains)||!actor.enabledDomains.includes(domain)))return false;
 if(actor.role==='admin')return true;
 const grant=actor.grants&&Object.hasOwn(actor.grants,domain)?actor.grants[domain]:undefined;
 return action==='read'?['read','write'].includes(grant):actor.role==='editor'&&grant==='write';
}
async function resolveWorkspaceActor(token,domain,action,request=fetch){
 if(typeof token!=='string'||token.length>16400||!/^Bearer \S+$/.test(token))throw new WorkspaceIdentityError(401);
 let response,actor;
 try{
  response=await request('http://127.0.0.1:5108/api/me',{headers:{authorization:token},signal:AbortSignal.timeout(4000),redirect:'error'});
  if(response.ok)actor=await response.json();
 }catch{throw new WorkspaceIdentityError(503);}
 if(!response.ok)throw new WorkspaceIdentityError([401,403].includes(response.status)?response.status:503);
 if(!validMembership(actor)||!mayAccess(actor,domain,action))throw new WorkspaceIdentityError(403);
 return actor;
}
exports.WorkspaceIdentityError=WorkspaceIdentityError;
exports.mayAccess=mayAccess;
exports.validMembership=validMembership;
exports.resolveWorkspaceActor=resolveWorkspaceActor;
