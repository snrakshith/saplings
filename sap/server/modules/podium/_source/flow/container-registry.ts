import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {isAbsolute} from 'node:path';
import {lstat,realpath} from 'node:fs/promises';
import {validImageRepository,type ImageRegistry} from './container-image.js';
const digest=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
/** Skopeo runs only in the publication host, not in the untrusted build sandbox.
 * Auth file is an operator-owned path; credentials are never argv or returned output. */
export function createSkopeoRegistry(config:{binary:string;authFile:string;repositories:readonly string[];command?:(args:string[],signal:AbortSignal)=>Promise<Buffer>}):ImageRegistry{
 if(!isAbsolute(config.binary)||!isAbsolute(config.authFile)||!config.repositories.length||config.repositories.length>100||config.repositories.some(r=>!validImageRepository(r)))throw Error('Invalid registry configuration.');
 const allowed=new Set(config.repositories);
 const run=config.command??((args:string[],signal:AbortSignal)=>new Promise<Buffer>((resolve,reject)=>{
  execFile(config.binary,args,{signal,timeout:180000,maxBuffer:4*1024*1024,encoding:'buffer',env:{PATH:'/usr/bin:/bin',HOME:process.env.HOME,REGISTRY_AUTH_FILE:config.authFile}},(error,stdout)=>error?reject(Error('Registry operation failed.')):resolve(stdout));
 }));
 async function archive(path:string){
  if(!isAbsolute(path)||path.includes(':')||await realpath(path)!==path)throw Error('Invalid OCI archive path.');
  const stat=await lstat(path);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size<1||stat.size>2*1024*1024*1024)throw Error('Invalid OCI archive.');
  return 'oci-archive:'+path;
 }
 async function manifest(args:string[],signal:AbortSignal){
  const data=await run(args,signal);
  if(signal.aborted||!data.length||data.length>4*1024*1024)throw Error('Invalid image manifest.');
  const value=JSON.parse(data.toString('utf8'));
  if(value.schemaVersion!==2||!['application/vnd.oci.image.manifest.v1+json','application/vnd.docker.distribution.manifest.v2+json'].includes(value.mediaType)||!value.config||!Array.isArray(value.layers)||value.layers.length>128)throw Error('Single-platform image manifest required.');
  return digest(data);
 }
 return {
  async digest(path,signal){return manifest(['inspect','--raw',await archive(path)],signal);},
  async publish(path,repository,tag,signal){
   if(!allowed.has(repository)||!/^build-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(tag)||signal.aborted)throw Error('Registry publication denied.');
   const source=await archive(path),destination='docker://'+repository+':'+tag;
   const expected=await manifest(['inspect','--raw',source],signal);
   if(signal.aborted)throw Error('Registry publication cancelled.');
   await run(['copy','--preserve-digests','--dest-tls-verify=true','--dest-authfile',config.authFile,source,destination],signal);
   // Verify the actual immutable tag, not just existence of a digest that could
   // have been published by an earlier operation. A mismatch is uncertain.
   const tagged=await manifest(['inspect','--raw','--tls-verify=true','--authfile',config.authFile,destination],signal);
   if(tagged!==expected)throw Error('Published tag digest mismatch.');
  },
  async observe(image,signal){
   const [repository,hash,...rest]=image.split('@sha256:');
   if(rest.length||!repository||!allowed.has(repository)||!/^[a-f0-9]{64}$/.test(hash??'')||signal.aborted)throw Error('Registry observation denied.');
   return manifest(['inspect','--raw','--tls-verify=true','--authfile',config.authFile,'docker://'+image],signal);
  }
 };
}
