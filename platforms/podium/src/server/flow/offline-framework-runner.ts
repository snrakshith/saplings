import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {isAbsolute,join,resolve,relative,sep} from 'node:path';
import {mkdtemp,lstat,realpath,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import type {StaticBuildRunner} from './website-worker.js';
import {relativePath,detectStaticFramework,artifactManifest,sha256} from './website-plan.js';
type Input=Parameters<StaticBuildRunner['build']>[0];
type Checkout={directory:string;commit:string;close():Promise<void>};
/** Trusted checkout must provide an isolated, immutable tree, not a shared developer workspace.
 * The image must contain Node, npm, a reviewed offline npm cache at /opt/npm-cache, and no credentials. */
export function createOfflineFrameworkRunner(config:{
 binary:string;image:string;checkout(input:Input):Promise<Checkout>;
 authorize(input:Input):Promise<boolean>;
}):StaticBuildRunner {
 if(!isAbsolute(config.binary)||!/^[a-z0-9][a-z0-9._:/-]+@sha256:[a-f0-9]{64}$/.test(config.image))throw Error('Pinned Podman binary/image configuration required.');
 const run=(args:string[],signal?:AbortSignal,timeout=30000)=>new Promise<string>((resolve,reject)=>{
  execFile(config.binary,args,{signal,timeout,maxBuffer:1024*1024,encoding:'utf8',env:{PATH:'/usr/bin:/bin',HOME:process.env.HOME,XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR}},(e,stdout)=>e?reject(Error('Isolated build command failed.')):resolve(stdout));
 });
 return {async build(input){
  const {release,signal}=input,p=release.plan;
  if(!['vite','astro'].includes(p.framework)||Object.keys(p.secrets).length||!await config.authorize(input))throw Error('Framework runner configuration denied.');
  const info=JSON.parse(await run(['info','--format','json'],signal));
  if(info?.host?.security?.rootless!==true)throw Error('Rootless Podman required.');
  const checkout=await config.checkout(input),name='podium-build-'+randomUUID();
  let out:string;
  try{out=await mkdtemp(join(await realpath(tmpdir()),'podium-site-'));}catch(e){await checkout.close();throw e;}
  let started=false;
  try{
   const source=resolve(checkout.directory,p.root);
   if(checkout.commit!==p.commit||!isAbsolute(checkout.directory)||await realpath(source)!==source||!source.startsWith(resolve(checkout.directory)+sep)&&source!==resolve(checkout.directory)||source.includes(',')||out.includes(','))throw Error('Checkout identity mismatch.');
   const packageFile=join(source,'package.json'),lock=join(source,'package-lock.json');
   for(const file of [packageFile,lock]){const st=await lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size>4*1024*1024)throw Error('Bounded npm lock and package required.');}
   if(detectStaticFramework(JSON.parse(await readFile(packageFile,'utf8')))!==p.framework)throw Error('Framework mismatch.');
   const output=relativePath(p.output);
   const prefix=p.framework==='vite'?'VITE_PUBLIC_':'PUBLIC_';
   const publicEnv=Object.entries(p.variables).flatMap(([key,value])=>{
    if(!key.startsWith(prefix)||!/^([A-Z_][A-Z0-9_]{0,63})$/.test(key)||/SECRET|PASSWORD|TOKEN|PRIVATE_KEY|API_KEY/.test(key)||typeof value!=='string'||value.length>1024||/[\x00-\x1f\x7f]/.test(value))throw Error('Unsafe public build variable.');
    return ['--env',key+'='+value];
   });
   if(signal.aborted||!await config.authorize(input))throw Error('Build authorization changed.');
   // Fixed shell program; untrusted values are argv, not interpolated shell text.
   const script='set -eu; cp -R /source/. /work/; cp -R /opt/npm-cache/. /cache/; cd /work; npm ci --offline --ignore-scripts --no-audit --no-fund --cache /cache; npm run build; test -d "$1"; cp -R "$1"/. /output/';
   started=true;
   await run(['run','--name',name,'--pull=never','--network=none','--read-only','--cap-drop=all','--security-opt=no-new-privileges','--userns=keep-id','--pids-limit=128','--memory=2g','--cpus=2','--tmpfs=/work:rw,size=1g,mode=1777','--tmpfs=/cache:rw,size=1g,mode=1777','--tmpfs=/tmp:rw,size=256m,mode=1777','--mount','type=bind,src='+source+',dst=/source,ro=true','--mount','type=bind,src='+out+',dst=/output','--env','HOME=/tmp',...publicEnv,'--entrypoint','/bin/sh',config.image,'-ec',script,'build',output],signal,12*60*1000);
   await run(['rm','-f',name]);started=false;
   const files:{path:string;data:Uint8Array}[]=[];let total=0,visited=0;
   async function walk(dir:string,depth:number){
    if(depth>12)throw Error('Output depth exceeded.');
    for(const entry of await readdir(dir,{withFileTypes:true})){
     if(++visited>10000)throw Error('Output count exceeded.');
     const full=join(dir,entry.name),path=relativePath(relative(out,full).split(sep).join('/')),st=await lstat(full);
     if(st.isSymbolicLink()||await realpath(full)!==full)throw Error('Unsafe output entry.');
     if(st.isDirectory()){await walk(full,depth+1);continue;}
     if(!st.isFile()||st.nlink!==1||st.size>10*1024*1024||(total+=st.size)>64*1024*1024)throw Error('Output exceeds budget.');
     if(!/\.(?:html|css|js|mjs|json|png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|txt|xml|webmanifest)$/i.test(path)||/(?:^|\/)(?:node_modules|src|server|config|package(?:-lock)?\.json|credentials\.json|secrets\.json)(?:\/|$)/i.test(path))throw Error('Unsupported public output.');
     const data=await readFile(full);if(data.length!==st.size)throw Error('Output changed.');files.push({path,data});
    }
   }
   await walk(out,0);artifactManifest(files.map(f=>({path:f.path,bytes:f.data.length,sha256:sha256(f.data)})));
   if(signal.aborted)throw Error('Build cancelled.');
   return {checkedOutCommit:checkout.commit,files};
  }finally{
   // Do not remove a mounted directory while a potentially running container still owns it.
   if(started)await run(['rm','-f',name]);
   await rm(out,{recursive:true,force:true});await checkout.close();
  }
 }};
}
