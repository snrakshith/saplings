import {artifactManifest,relativePath,sha256} from './website-plan.js';
const max=64*1024*1024;
const blocked=/(?:^|\/)(?:node_modules|src|server|config|package(?:-lock)?\.json|credentials\.json|secrets\.json)(?:\/|$)/i;
const publicFile=/\.(?:html|css|js|mjs|json|png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|txt|xml|webmanifest)$/i;
function ascii(b:Buffer){const zero=b.indexOf(0);return b.subarray(0,zero<0?b.length:zero).toString('ascii').trimEnd();}
function octal(b:Buffer){const text=ascii(b).trim();if(!/^[0-7]+$/.test(text))throw Error('Invalid archive number.');const n=parseInt(text,8);if(!Number.isSafeInteger(n))throw Error('Invalid archive number.');return n;}
/** Decode only bounded regular USTAR files in memory. No archive extraction onto a host filesystem. */
export function readBuildArchive(bytes:Buffer){
 if(bytes.length>max+8*1024*1024||bytes.length%512!==0)throw Error('Invalid archive size.');
 const files:{path:string;data:Uint8Array}[]=[],seen=new Set<string>();let offset=0,total=0,entries=0,ended=false;
 while(offset+512<=bytes.length){
  const h=bytes.subarray(offset,offset+512);offset+=512;
  if(h.every(x=>x===0)){
   if(offset+512>bytes.length||!bytes.subarray(offset).every(x=>x===0))throw Error('Invalid archive terminator.');
   ended=true;break;
  }
  if(++entries>10000||h.subarray(257,263).toString('ascii')!=='ustar\0')throw Error('Unsupported archive format.');
  let sum=0;for(let i=0;i<512;i++)sum+=i>=148&&i<156?32:h[i]!;
  if(octal(h.subarray(148,156))!==sum)throw Error('Invalid archive checksum.');
  const type=h[156],size=octal(h.subarray(124,136)),name=ascii(h.subarray(0,100)),prefix=ascii(h.subarray(345,500));
  const raw=(prefix?prefix+'/':'')+name;
  if(type===53&&size===0&&(raw==='.'||raw==='./'))continue;
  const path=relativePath(raw.replace(/^\.\//,'').replace(/\/$/,''));
  if(seen.has(path.toLowerCase())||path.split('/').length>12||blocked.test(path))throw Error('Unsafe archive path.');
  seen.add(path.toLowerCase());
  if(type===53&&size===0)continue;
  if(type!==0&&type!==48||size>10*1024*1024||(total+=size)>max||!publicFile.test(path))throw Error('Unsupported archive entry.');
  const padded=Math.ceil(size/512)*512;
  if(offset+padded>bytes.length)throw Error('Truncated archive.');
  files.push({path,data:Buffer.from(bytes.subarray(offset,offset+size))});offset+=padded;
 }
 if(!ended)throw Error('Unterminated archive.');
 artifactManifest(files.map(f=>({path:f.path,bytes:f.data.length,sha256:sha256(f.data)})));
 return files;
}
/** Offline builds use an immutable npm registry lockfile; no git, file, workspace links or arbitrary URLs. */
export function validateOfflineLockfile(value:unknown){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid npm lockfile.');
 const lock=value as Record<string,unknown>,packages=lock.packages;
 if(![2,3].includes(Number(lock.lockfileVersion))||!packages||typeof packages!=='object'||Array.isArray(packages)||!Object.hasOwn(packages,'')||Object.keys(packages).length>10000)throw Error('Bounded npm v2/v3 lockfile required.');
 for(const [path,raw] of Object.entries(packages)){
  if(path==='')continue;
  if(!path.startsWith('node_modules/')||path.split('/').some(p=>p==='..'||p==='.')||!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Unsafe dependency path.');
  const p=raw as Record<string,unknown>;
  if(p.link===true||typeof p.resolved!=='string'||typeof p.integrity!=='string'||!/^sha512-[A-Za-z0-9+/]{86}==$/.test(p.integrity))throw Error('Registry integrity required.');
  const url=new URL(p.resolved);
  if(url.origin!=='https://registry.npmjs.org'||url.username||url.password||url.search||url.hash||!url.pathname.endsWith('.tgz'))throw Error('Unsupported dependency origin.');
 }
}
