import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {isAbsolute,join,resolve,sep} from 'node:path';
import {lstat,realpath,readFile} from 'node:fs/promises';
import type {StaticBuildRunner} from './website-worker.js';
import {relativePath,detectStaticFramework} from './website-plan.js';
import {WebsiteBuildFailure,buildCommandFailure} from './build-diagnostics.js';
import {readBuildArchive,validateOfflineLockfile} from './build-archive.js';
type Input=Parameters<StaticBuildRunner['build']>[0];
type Checkout={directory:string;commit:string;close():Promise<void>};
/** Trusted checkout must provide an isolated, immutable tree, not a shared developer workspace.
 * The image must contain Node, npm, a reviewed offline npm cache at /opt/npm-cache, and no credentials. */
export function createOfflineFrameworkRunner(config:{
 binary:string;image:string;checkout(input:Input):Promise<Checkout>;
 authorize(input:Input):Promise<boolean>;
 /** Test seam, never supplied by a request. */
 command?:(args:string[],signal?:AbortSignal,timeout?:number,maxBuffer?:number)=>Promise<Buffer>;
}):StaticBuildRunner {
 if(!isAbsolute(config.binary)||!/^[a-z0-9][a-z0-9._:/-]+@sha256:[a-f0-9]{64}$/.test(config.image))throw Error('Pinned Podman binary/image configuration required.');
 const run=config.command??((args:string[],signal?:AbortSignal,timeout=30000,maxBuffer=1024*1024)=>new Promise<Buffer>((resolve,reject)=>{
  execFile(config.binary,args,{signal,timeout,maxBuffer,encoding:'buffer',env:{PATH:'/usr/bin:/bin',HOME:process.env.HOME,XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR}},(e,stdout)=>e?reject(args[0]==='run'?buildCommandFailure(e.code):new WebsiteBuildFailure('sandbox-failed')):resolve(stdout));
 }));
 return {async build(input){
  const {release,signal}=input,p=release.plan;
  if(!['vite','astro'].includes(p.framework)||Object.keys(p.secrets).length||signal.aborted||!await config.authorize(input)||signal.aborted)throw Error('Framework runner configuration denied.');
  const info=JSON.parse((await run(['info','--format','json'],signal)).toString('utf8'));
  if(info?.host?.security?.rootless!==true)throw new WebsiteBuildFailure('sandbox-failed');
  await input.report?.('sandbox-validated');
  const checkout=await config.checkout(input).catch(()=>{throw new WebsiteBuildFailure('source-rejected');}),name='podium-build-'+randomUUID();
  let started=false;
  try{
   const source=resolve(checkout.directory,p.root);
   if(checkout.commit!==p.commit||!isAbsolute(checkout.directory)||await realpath(source)!==source||!source.startsWith(resolve(checkout.directory)+sep)&&source!==resolve(checkout.directory)||source.includes(','))throw Error('Checkout identity mismatch.');
   await input.report?.('source-verified');
   const packageFile=join(source,'package.json'),lock=join(source,'package-lock.json');
   for(const file of [packageFile,lock]){const st=await lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size>4*1024*1024)throw Error('Bounded npm lock and package required.');}
   if(detectStaticFramework(JSON.parse(await readFile(packageFile,'utf8')))!==p.framework)throw Error('Framework mismatch.');
   try{validateOfflineLockfile(JSON.parse(await readFile(lock,'utf8')));}catch{throw new WebsiteBuildFailure('dependencies-failed');}
   await input.report?.('lockfile-validated');
   const output=relativePath(p.output);
   const prefix=p.framework==='vite'?'VITE_PUBLIC_':'PUBLIC_';
   const publicEnv=Object.entries(p.variables).flatMap(([key,value])=>{
    if(!key.startsWith(prefix)||!/^([A-Z_][A-Z0-9_]{0,63})$/.test(key)||/SECRET|PASSWORD|TOKEN|PRIVATE_KEY|API_KEY/.test(key)||typeof value!=='string'||value.length>1024||/[\x00-\x1f\x7f]/.test(value))throw Error('Unsafe public build variable.');
    return ['--env',key+'='+value];
   });
   if(signal.aborted||!await config.authorize(input)||signal.aborted)throw Error('Build authorization changed.');
   // Fixed shell program; untrusted values are argv, not interpolated shell text.
   // Build output remains inside bounded tmpfs. Capture only a bounded archive; npm output is never persisted.
   const script='set -eu; cp -R /source/. /work/ || exit 10; cp -R /opt/npm-cache/. /cache/ || exit 10; cd /work || exit 10; npm ci --offline --ignore-scripts --no-audit --no-fund --cache /cache >&2 || exit 11; npm run build >&2 || exit 12; test -d "$1" || exit 13; test "$(realpath "$1")" = "/work/$1" || exit 13; tar --format=ustar -C "$1" -cf - . || exit 14';
   started=true;
   const archive=await run(['run','--name',name,'--log-driver=none','--pull=never','--http-proxy=false','--image-volume=ignore','--network=none','--read-only','--cap-drop=all','--security-opt=no-new-privileges','--userns=keep-id','--pids-limit=128','--memory=2g','--cpus=2','--tmpfs=/work:rw,size=1g,mode=1777','--tmpfs=/cache:rw,size=1g,mode=1777','--tmpfs=/tmp:rw,size=256m,mode=1777','--mount','type=bind,src='+source+',dst=/source,ro=true','--env','HOME=/tmp',...publicEnv,'--entrypoint','/bin/sh',config.image,'-ec',script,'build',output],signal,12*60*1000,72*1024*1024);
   await run(['rm','-f',name]);started=false;
   if(signal.aborted)throw Error('Build cancelled.');
   await input.report?.('build-command-completed');
   let files:ReturnType<typeof readBuildArchive>;
   try{files=readBuildArchive(archive);}catch{throw new WebsiteBuildFailure('output-invalid');}
   await input.report?.('archive-validated');
   return {checkedOutCommit:checkout.commit,files};
  }finally{
   // Do not remove a mounted directory while a potentially running container still owns it.
   if(started)await run(['rm','-f',name]);
   await checkout.close();
  }
 }};
}
