import {execFile} from 'node:child_process';
import {mkdtemp,realpath,lstat,readdir,readFile,writeFile,rm} from 'node:fs/promises';
import {isAbsolute,resolve,join,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {validateImageBuild,type ImageBuildInput,type ImageArchive} from './container-image.js';
/** Strict offline single-stage Dockerfile profile. No remote ADD, external stage,
 * build mounts, parser directives, inherited shell features or dynamic base images.
 * This is a policy restriction, not a general Dockerfile parser. */
export function validateOfflineContainerfile(text:string,baseImages:ReadonlySet<string>){
 if(!text||text.length>64*1024||/[\r\x00]/.test(text))throw Error('Invalid Containerfile.');
 let from=0,nonRoot=false;
 for(const raw of text.split('\n')){
  const line=raw.trim();
  if(!line)continue;
  if(line.startsWith('#')){if(/^#\s*(syntax|escape|check)\s*=/i.test(line))throw Error('Containerfile directive denied.');continue;}
  if(line.endsWith('\\')||line.includes('<<'))throw Error('Multiline Containerfile instructions are not supported.');
  const m=/^([A-Z]+)\s+(.+)$/i.exec(line);if(!m)throw Error('Invalid Containerfile instruction.');
  const instruction=m[1]!.toUpperCase(),value=m[2]!;
  if(instruction==='FROM'){if(++from!==1||!baseImages.has(value))throw Error('Pinned approved base image required.');continue;}
  if(from!==1||!['RUN','COPY','WORKDIR','USER','ENV','EXPOSE','CMD','ENTRYPOINT','LABEL','HEALTHCHECK'].includes(instruction)||instruction==='COPY'&&value.startsWith('--')||instruction==='RUN'&&value.startsWith('--'))throw Error('Unsupported Containerfile instruction.');
  if(instruction==='LABEL'&&/io\.containers\.capabilities/i.test(value))throw Error('Capability override denied.');
  if(instruction==='USER')nonRoot=/^[1-9][0-9]{0,8}(?::[1-9][0-9]{0,8})?$/.test(value);
 }
 if(from!==1||!nonRoot)throw Error('Explicit numeric non-root runtime user required.');
}
type Checkout={directory:string;commit:string;close():Promise<void>};
/** Run on a dedicated disposable, credential-free rootless builder with preloaded
 * bases. Checkout must be a verified immutable snapshot, not a shared working tree.
 * Registry credentials and signing keys belong to the separate publication host. */
export function createOfflineContainerBuilder(config:{
 binary:string;builderId:string;baseImages:readonly string[];
 checkout(input:ImageBuildInput):Promise<Checkout>;
 authorize(input:ImageBuildInput):Promise<boolean>;
 command?:(args:string[],signal:AbortSignal,timeout:number)=>Promise<Buffer>;
}){
 if(!isAbsolute(config.binary)||!config.baseImages.length||config.baseImages.length>32||config.baseImages.some(i=>!/^[a-z0-9][a-z0-9._:/-]+@sha256:[a-f0-9]{64}$/.test(i))||!/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(config.builderId))throw Error('Invalid offline builder.');
 const bases=new Set(config.baseImages);
 const run=config.command??((args:string[],signal:AbortSignal,timeout:number)=>new Promise<Buffer>((resolve,reject)=>{
  execFile(config.binary,args,{signal,timeout,maxBuffer:4*1024*1024,encoding:'buffer',env:{PATH:'/usr/bin:/bin',HOME:process.env.HOME,XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR}},(error,stdout)=>error?reject(Error('Container build command failed.')):resolve(stdout));
 }));
 return async function build(raw:ImageBuildInput):Promise<ImageArchive>{
  const input={...validateImageBuild(raw),signal:raw.signal},signal=input.signal;
  const guard=async()=>{if(signal.aborted||!await config.authorize(input)||signal.aborted)throw Error('Container build denied.');};
  await guard();
  const info=JSON.parse((await run(['info','--format','json'],signal,10000)).toString('utf8'));
  if(info?.host?.security?.rootless!==true)throw Error('Rootless build host required.');
  const checkout=await config.checkout(input),tag='localhost/podium-build:'+randomUUID();
  let directory:string|undefined,started=false,handedOff=false;
  try{
   const source=resolve(checkout.directory);
   if(checkout.commit!==input.commit||!isAbsolute(checkout.directory)||await realpath(source)!==source)throw Error('Checkout identity mismatch.');
   let entries=0,total=0;
   async function scan(path:string,depth:number){
    if(depth>24)throw Error('Build context too deep.');
    for(const entry of await readdir(path,{withFileTypes:true})){
     if(++entries>10000||signal.aborted||/^(?:\.git|\.env(?:\..*)?|\.npmrc|\.netrc|\.docker|\.ssh|credentials\.json)$/i.test(entry.name))throw Error('Unsafe build context.');
     const child=join(path,entry.name),stat=await lstat(child);
     if(stat.isSymbolicLink()||!stat.isFile()&&!stat.isDirectory())throw Error('Unsafe build context entry.');
     if(stat.isDirectory())await scan(child,depth+1);
     else if(stat.nlink!==1||(total+=stat.size)>256*1024*1024)throw Error('Build context exceeds limit.');
    }
   }
   await scan(source,0);
   const file=resolve(source,input.dockerfile),stat=await lstat(file);
   if(!file.startsWith(source+sep)||await realpath(file)!==file||!stat.isFile()||stat.size>64*1024)throw Error('Invalid Containerfile.');
   validateOfflineContainerfile(await readFile(file,'utf8'),bases);
   directory=await mkdtemp(join(tmpdir(),'podium-oci-'));
   const authFile=join(directory,'empty-auth.json'),archive=join(directory,'image.tar');
   await writeFile(authFile,'{"auths":{}}',{mode:0o600,flag:'wx'});
   await guard();started=true;
   await run(['build','--pull=never','--network=none','--isolation=oci','--cap-drop=all','--security-opt=no-new-privileges','--memory=2g','--cpus=2','--layers=false','--format=oci','--http-proxy=false','--authfile',authFile,'--tag',tag,'--file',file,source],signal,12*60*1000);
   await guard();
   await run(['save','--format','oci-archive','--output',archive,tag],signal,60000);
   const saved=await lstat(archive);
   if(!saved.isFile()||saved.isSymbolicLink()||saved.nlink!==1||saved.size<1||saved.size>2*1024*1024*1024)throw Error('Invalid OCI output.');
   await guard();
   await run(['rmi',tag],AbortSignal.timeout(30000),30000);started=false;
   await checkout.close();
   const owned=directory;handedOff=true;
   return {path:archive,commit:input.commit,builderId:config.builderId,async close(){await rm(owned,{recursive:true,force:true});}};
  }finally{
   if(!handedOff){
    // A failed cleanup is an operator incident: discard this dedicated builder.
    try{if(started)await run(['rmi','-f',tag],AbortSignal.timeout(30000),30000);}
    finally{try{await checkout.close();}finally{if(directory)await rm(directory,{recursive:true,force:true});}}
   }
  }
 };
}
