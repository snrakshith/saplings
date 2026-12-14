import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat,readdir,realpath } from 'node:fs/promises';
import { join,relative,resolve,sep } from 'node:path';
export type MobileArtifact = {path:string;bytes:number;sha256:string;format:'aab'|'apk'|'ipa'};
/** Discover artifacts only inside a trusted, frozen build output directory. The runner
 * must stop all processes and mount the output read-only before invoking this function. */
export async function discoverMobileArtifacts(root:string,platform:'android'|'ios'):Promise<MobileArtifact[]>{
 const base=resolve(root);
 if(await realpath(base)!==base||!(await lstat(base)).isDirectory())throw Error('Canonical output directory required.');
 const result:MobileArtifact[]=[];
 let visited=0,total=0;
 async function walk(dir:string,depth:number){
  if(depth>12)throw Error('Artifact tree too deep.');
  for(const entry of await readdir(dir,{withFileTypes:true})){
   if(++visited>10000)throw Error('Artifact tree exceeds entry limit.');
   const path=join(dir,entry.name), rel=relative(base,path).split(sep).join('/');
   if(!/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*(?:\/[a-zA-Z0-9_][a-zA-Z0-9_.-]*)*$/.test(rel))throw Error('Invalid artifact path.');
   const info=await lstat(path);
   if(info.isSymbolicLink()||await realpath(path)!==path)throw Error('Symlinks are forbidden.');
   if(info.isDirectory()){await walk(path,depth+1);continue;}
   if(!info.isFile()||info.nlink!==1)throw Error('Unsupported artifact entry.');
   const format=platform==='android'?(rel.endsWith('.aab')?'aab':rel.endsWith('.apk')?'apk':null):rel.endsWith('.ipa')?'ipa':null;
   if(!format)continue;
   if(info.size<1||info.size>2*1024**3||result.length>=32||(total+=info.size)>4*1024**3)throw Error('Artifact size/count limit exceeded.');
   const hash=createHash('sha256');let bytes=0;
   for await(const chunk of createReadStream(path)){bytes+=chunk.length;if(bytes>info.size)throw Error('Artifact changed.');hash.update(chunk);}
   if(bytes!==info.size)throw Error('Artifact changed.');
   result.push({path:rel,bytes,sha256:hash.digest('hex'),format});
  }
 }
 await walk(base,0);
 if(!result.length)throw Error('No platform artifact found.');
 return result.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export function selectStoreArtifact(artifacts:readonly MobileArtifact[],platform:'android'|'ios'){
 const format=platform==='android'?'aab':'ipa';
 const matches=artifacts.filter(a=>a.format===format);
 if(matches.length!==1)throw Error('Exactly one store artifact required.');
 return matches[0]!;
}
