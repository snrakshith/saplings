import {createHash,createSign} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm,realpath} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {object,InputError} from '../input.js';
import type {WebsiteScope,WebsiteRelease,WebsitePlan,WebsitePreview} from '../../shared/website-delivery.js';
import type {StaticBuildRunner} from './website-worker.js';
import {relativePath,sha256,verifyGithubSignature,websitePlan,detectStaticFramework} from './website-plan.js';

export type GithubSourceBinding={scope:WebsiteScope;repository:string;repositoryId:number;installationId:number;branch:string;root:string;output:string;framework?:WebsitePlan['framework']};
const scopeKey=(s:WebsiteScope)=>JSON.stringify([s.projectId,s.tenantId,s.environment]);
function validBinding(b:GithubSourceBinding){
 if(!b||!b.scope||!['development','staging','production','test'].includes(b.scope.environment)||
 !/^[a-z0-9][a-z0-9-]{0,39}$/.test(b.scope.projectId)||!b.scope.tenantId||!Number.isSafeInteger(b.repositoryId)||b.repositoryId<1||
 !Number.isSafeInteger(b.installationId)||b.installationId<1||!/^refs\/heads\/[a-zA-Z0-9][a-zA-Z0-9_./-]{0,150}$/.test(b.branch)||
 b.branch.includes('..'))throw Error('Invalid GitHub source binding.');
 const plan=websitePlan({repository:b.repository,commit:'a'.repeat(40),framework:b.framework??'static',root:b.root,output:b.output});
 if(plan.repository!==b.repository||[plan.root,plan.output].every(v=>v==='.'))throw Error('Canonical repository required.');
 return structuredClone(b);
}
export function githubSource(config:{appId:string;privateKey?:string;signAppJwt?:(scope:WebsiteScope,body:string,signal:AbortSignal)=>Promise<string>;bindings:readonly GithubSourceBinding[]},send=fetch,now=Date.now){
 if(!/^\d{1,20}$/.test(config.appId)||(!config.privateKey&&!config.signAppJwt)||(!!config.privateKey&&!!config.signAppJwt)||!Array.isArray(config.bindings)||!config.bindings.length||config.bindings.length>100)throw Error('Invalid GitHub App source configuration.');
 const bindings=config.bindings.map(validBinding);
 if(new Set(bindings.map(b=>scopeKey(b.scope))).size!==bindings.length)throw Error('Duplicate GitHub source binding.');
 function binding(scope:WebsiteScope,plan:WebsitePlan){
  const b=bindings.find(b=>scopeKey(b.scope)===scopeKey(scope));
  if(!b||plan.repository!==b.repository||plan.root!==b.root||plan.output!==b.output||plan.framework!==(b.framework??'static')||Object.keys(plan.secrets).length)throw new InputError('Unbound static repository or unsupported build plan.',403);
  return b;
 }
 async function jwt(scope:WebsiteScope,signal:AbortSignal){
  const enc=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString('base64url');
  const iat=Math.floor(now()/1000)-30,body=enc({alg:'RS256',typ:'JWT'})+'.'+enc({iat,exp:iat+300,iss:config.appId});
  const signature=config.signAppJwt?await config.signAppJwt(scope,body,signal):createSign('RSA-SHA256').update(body).sign(config.privateKey!).toString('base64url');
  if(signal.aborted||! /^[A-Za-z0-9_-]{128,2048}$/.test(signature))throw Error('GitHub signing unavailable.');
  return body+'.'+signature;
 }
 async function request(path:string,token:string,signal:AbortSignal,body?:unknown,limit=8*1024*1024){
  const res=await send('https://api.github.com'+path,{method:body===undefined?'GET':'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(30000)]),headers:{authorization:'Bearer '+token,accept:'application/vnd.github+json','x-github-api-version':'2022-11-28',...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(!res.ok||!res.body){await res.body?.cancel();throw Error('GitHub source unavailable.');}
  const reader=res.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{for(;;){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>limit){await reader.cancel();throw Error('GitHub source exceeds limit.');}chunks.push(x.value);}}
  finally{reader.releaseLock();}
  return object(JSON.parse(Buffer.concat(chunks).toString('utf8')));
 }
 const sha=/^[a-f0-9]{40}$/;
 const publicFile=/\.(?:html|css|js|mjs|json|png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|txt|xml|webmanifest)$/i;
 const blocked=/(?:^|\/)(?:node_modules|src|server|config|package(?:-lock)?\.json|tsconfig\.json|credentials\.json|secrets\.json)(?:\/|$)/i;
 async function source({scope,release,signal}:Parameters<StaticBuildRunner['build']>[0]){
   const b=binding(scope,release.plan),base='/repos/'+b.repository;
   const preview=release.plan.preview,permissions=preview===null?{contents:'read'}:{contents:'read',pull_requests:'read'};
   const issued=await request('/app/installations/'+b.installationId+'/access_tokens',await jwt(scope,signal),signal,{repository_ids:[b.repositoryId],permissions});
   const granted=object(issued.permissions);
   if(typeof issued.token!=='string'||!issued.token||granted.contents!=='read'||preview!==null&&granted.pull_requests!=='read'||Object.entries(granted).some(([k,v])=>!['contents','metadata',...(preview===null?[]:['pull_requests'])].includes(k)||v!=='read'))throw Error('GitHub read token unavailable.');
   const token=issued.token;
   const repo=await request(base,token,signal);
   if(repo.id!==b.repositoryId||String(repo.full_name).toLowerCase()!==b.repository)throw Error('GitHub repository binding changed.');
   // Immutable SHA alone is not branch authorization: enforce reachability or the exact open PR head.
   if(preview===null){
    const branch=await request(base+'/git/ref/'+b.branch.slice(5).split('/').map(encodeURIComponent).join('/'),token,signal);
    const head=object(branch.object);
    if(branch.ref!==b.branch||head.type!=='commit'||typeof head.sha!=='string'||!sha.test(head.sha))throw Error('Bound branch receipt mismatch.');
    if(head.sha!==release.plan.commit){
     const comparison=await request(base+'/compare/'+release.plan.commit+'...'+head.sha+'?per_page=1',token,signal,undefined,8*1024*1024);
     if(comparison.status!=='ahead'||object(comparison.base_commit).sha!==release.plan.commit||object(comparison.merge_base_commit).sha!==release.plan.commit)throw Error('Commit is outside the bound branch.');
    }
   }else{
    if(scope.environment==='production'||!/^pr-[1-9][0-9]{0,9}$/.test(preview))throw Error('Invalid preview source.');
    const pr=await request(base+'/pulls/'+preview.slice(3),token,signal),from=object(pr.head),to=object(pr.base);
    if(pr.number!==Number(preview.slice(3))||pr.state!=='open'||pr.merged===true||from.sha!==release.plan.commit||object(from.repo).id!==b.repositoryId||object(to.repo).id!==b.repositoryId||'refs/heads/'+to.ref!==b.branch)throw Error('Commit is not the bound open pull request head.');
   }
   const revision=await request(base+'/git/commits/'+release.plan.commit,token,signal);
   const treeSha=object(revision.tree).sha;
   if(revision.sha!==release.plan.commit||typeof treeSha!=='string'||!sha.test(treeSha))throw Error('GitHub commit receipt mismatch.');
   const tree=await request(base+'/git/trees/'+treeSha+'?recursive=1',token,signal);
   if(tree.sha!==treeSha||tree.truncated!==false||!Array.isArray(tree.tree)||tree.tree.length>10000)throw Error('Incomplete GitHub tree.');
   return {b,base,token,tree:tree.tree.map(object)};
 }
 async function readBlob(entry:Record<string,unknown>,base:string,token:string,signal:AbortSignal){
    const blob=await request(base+'/git/blobs/'+entry.sha,token,signal,undefined,8*1024*1024);
    if(blob.sha!==entry.sha||blob.encoding!=='base64'||typeof blob.content!=='string'||blob.size!==entry.size)throw Error('GitHub blob receipt mismatch.');
    const data=Buffer.from(blob.content.replace(/\s/g,''),'base64');
    if(data.length!==entry.size||createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex')!==entry.sha)throw Error('Git blob integrity mismatch.');
    return data;
 }
 const runner:StaticBuildRunner={
  async build(input){
   const {release,signal}=input;
   if(release.plan.framework!=='static'||Object.keys(release.plan.variables).length)throw Error('Static source runner requires prebuilt public files.');
   const {b,base,token,tree}=await source(input);
   const prefix=[b.root,b.output].filter(x=>x!=='.').join('/');
   // Only a dedicated public output directory is permitted; never publish a repository root.
   if(!prefix)throw Error('Dedicated static output directory required.');
   const entries=tree.filter(x=>typeof x.path==='string'&&x.path.startsWith(prefix+'/')&&x.type!=='tree');
   if(!entries.length||entries.length>1000)throw Error('Static output file count exceeds limit.');
   const files:{path:string;data:Uint8Array}[]=[];let total=0;
   for(const entry of entries){
    const path=relativePath(String(entry.path).slice(prefix.length+1));
    if(entry.type!=='blob'||entry.mode!=='100644'||typeof entry.sha!=='string'||!sha.test(entry.sha)||!publicFile.test(path)||blocked.test(path)||typeof entry.size!=='number'||!Number.isSafeInteger(entry.size)||entry.size<0||entry.size>5*1024*1024||(total+=entry.size)>64*1024*1024)throw Error('Unsafe or oversized static output.');
    files.push({path,data:await readBlob(entry,base,token,signal)});
   }
   return {checkedOutCommit:release.plan.commit,files};
  }
 };
 async function checkout(input:Parameters<StaticBuildRunner['build']>[0]){
  const {release,signal}=input,p=release.plan;
  if(p.framework!=='vite'&&p.framework!=='astro')throw Error('Framework checkout required.');
  const {b,base,token,tree}=await source(input),prefix=b.root==='.'?'':b.root+'/';
  const entries=tree.filter(e=>typeof e.path==='string'&&e.path.startsWith(prefix)&&e.type!=='tree');
  if(!entries.length||entries.length>2000)throw Error('Framework source count exceeds limit.');
  const directory=await mkdtemp(join(await realpath(tmpdir()),'podium-source-'));
  const seen=new Set<string>();let total=0;
  try{
   for(const entry of entries){
    if(signal.aborted)throw Error('Checkout cancelled.');
    const raw=String(entry.path),relative=raw.slice(prefix.length);
    // Repository metadata does not participate in framework builds. Do not copy dotfiles or credentials.
    if(relative==='.gitignore'||relative==='.gitattributes'||relative.startsWith('.github/'))continue;
    const path=relativePath(raw);
    const local=path.slice(prefix.length);
    if(!local||entry.type!=='blob'||entry.mode!=='100644'||typeof entry.sha!=='string'||!sha.test(entry.sha)||typeof entry.size!=='number'||!Number.isSafeInteger(entry.size)||entry.size<0||entry.size>5*1024*1024||(total+=entry.size)>64*1024*1024||seen.has(path.toLowerCase())||local.split('/').some(s=>['node_modules','credentials.json','secrets.json'].includes(s.toLowerCase()))||local===p.output||local.startsWith(p.output+'/'))throw Error('Unsafe framework source tree.');
    seen.add(path.toLowerCase());
    const target=join(directory,path);await mkdir(dirname(target),{recursive:true,mode:0o700});
    await writeFile(target,await readBlob(entry,base,token,signal),{flag:'wx',mode:0o600});
   }
   const pkg=join(directory,p.root,'package.json'),lock=join(directory,p.root,'package-lock.json');
   if(!seen.has((prefix+'package.json').toLowerCase())||!seen.has((prefix+'package-lock.json').toLowerCase()))throw Error('Framework package and lockfile required.');
   const {readFile}=await import('node:fs/promises');
   if(detectStaticFramework(JSON.parse(await readFile(pkg,'utf8')))!==p.framework||!(await readFile(lock)).length)throw Error('Framework checkout mismatch.');
   if(signal.aborted)throw Error('Checkout cancelled.');
   return {directory,commit:p.commit,close:()=>rm(directory,{recursive:true,force:true})};
  }catch(e){await rm(directory,{recursive:true,force:true});throw e;}
 }
 return {runner,checkout};
}
export function githubStaticSource(config:Parameters<typeof githubSource>[0],send=fetch,now=Date.now){return githubSource(config,send,now).runner;}

/** Signed raw push ingestion. Body hash provides replay-stable idempotency even if a delivery header is changed.
 * Host chooses bindings and checks that a repository remains authorized. Never auto-approves. */
export async function ingestGithubStaticPush(input:{body:Uint8Array;signature:string;secret:string;binding:GithubSourceBinding;authorize:(binding:GithubSourceBinding)=>Promise<boolean>;request:(scope:WebsiteScope,actor:string,idem:string,plan:WebsitePlan)=>WebsiteRelease|Promise<WebsiteRelease>}){
 if(!verifyGithubSignature(input.body,input.signature,input.secret))throw new InputError('Invalid webhook signature.',403);
 const b=validBinding(input.binding),event=object(JSON.parse(Buffer.from(input.body).toString('utf8')));
 const repo=object(event.repository),installation=object(event.installation);
 if(repo.id!==b.repositoryId||String(repo.full_name).toLowerCase()!==b.repository||installation.id!==b.installationId||event.ref!==b.branch||event.deleted!==false||typeof event.after!=='string'||!/^([a-f0-9]{40})$/.test(event.after)||/^0{40}$/.test(event.after)||!await input.authorize(b))throw new InputError('Webhook not authorized for this scope.',403);
 const plan=websitePlan({repository:b.repository,commit:event.after,framework:b.framework??'static',root:b.root,output:b.output});
 return input.request(b.scope,'github-app:'+b.installationId,sha256(input.body),plan);
}

/** Only merged PRs are terminal. Closed-unmerged PRs can reopen and are deliberately not retired.
 * The host reserves a preview namespace for this single bound repository and authorizes that scope. */
export async function ingestGithubMergedPreview(input:{body:Uint8Array;signature:string;secret:string;binding:GithubSourceBinding;authorize:(binding:GithubSourceBinding)=>Promise<boolean>;retire:(scope:WebsiteScope,preview:string,repository:string)=>WebsitePreview|Promise<WebsitePreview>}){
 if(!verifyGithubSignature(input.body,input.signature,input.secret))throw new InputError('Invalid webhook signature.',403);
 const b=validBinding(input.binding),event=object(JSON.parse(Buffer.from(input.body).toString('utf8'))),repo=object(event.repository),installation=object(event.installation),pr=object(event.pull_request),base=object(pr.base),baseRepo=object(base.repo);
 if(b.scope.environment==='production'||repo.id!==b.repositoryId||String(repo.full_name).toLowerCase()!==b.repository||installation.id!==b.installationId||baseRepo.id!==b.repositoryId||'refs/heads/'+base.ref!==b.branch||typeof event.number!=='number'||!Number.isSafeInteger(event.number)||event.number<1||event.number>9999999999||pr.number!==event.number||!await input.authorize(b))throw new InputError('Pull request webhook not authorized.',403);
 if(event.action!=='closed'||pr.merged!==true)return null;
 return input.retire(b.scope,'pr-'+event.number,b.repository);
}

/** Signed close/reopen observation. Updated timestamps fence out-of-order delivery.
 * Only merged PRs are terminal; unmerged closure is reversible and never approves a build. */
export async function ingestGithubPreviewLifecycle(input:{body:Uint8Array;signature:string;secret:string;binding:GithubSourceBinding;authorize:(binding:GithubSourceBinding)=>Promise<boolean>;retire:(scope:WebsiteScope,preview:string,repository:string)=>WebsitePreview|Promise<WebsitePreview>;observe:(scope:WebsiteScope,preview:string,repository:string,state:'open'|'closed',at:number)=>WebsitePreview|Promise<WebsitePreview>}){
 const terminal=await ingestGithubMergedPreview(input);
 if(terminal)return terminal;
 const b=validBinding(input.binding),event=object(JSON.parse(Buffer.from(input.body).toString('utf8'))),pr=object(event.pull_request);
 if(!['closed','reopened','opened','synchronize'].includes(String(event.action)))return null;
 const state=event.action==='closed'?'closed':'open';
 if(pr.state!==state||typeof pr.updated_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(pr.updated_at))throw new InputError('Invalid preview lifecycle event.',403);
 const at=Date.parse(pr.updated_at);if(!Number.isSafeInteger(at)||at<1||at>Date.now()+300000)throw new InputError('Invalid preview observation time.',403);
 return input.observe(b.scope,'pr-'+event.number,b.repository,state,at);
}
