import {createServer,type IncomingMessage,type ServerResponse} from 'node:http';
import type {StorageAdapter} from '@saplings/sdk';
import type {WebsiteScope,WebsiteRelease} from '../../shared/website-delivery.js';
import {artifactNamespace,bindArtifactReader} from './artifact-storage.js';
import {artifactManifest,relativePath,sha256,validDomain,previewHostname} from './website-plan.js';

type Binding={host:string;scope:WebsiteScope;preview?:string;previewSuffix?:string};
type Source={selectedRelease(scope:WebsiteScope):WebsiteRelease|null|Promise<WebsiteRelease|null>;selectedPreview?(scope:WebsiteScope,preview:string):WebsiteRelease|null|Promise<WebsiteRelease|null>};
const types:Record<string,string>={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',json:'application/json',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml',ico:'image/x-icon',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',txt:'text/plain; charset=utf-8',xml:'application/xml',webmanifest:'application/manifest+json'};
/** Separate read-only origin, never mounted on the Podium/control-plane origin.
 * Deploy behind a trusted TLS reverse proxy with exact Host routing and no shared cookies.
 * Host configuration, not request headers, chooses the tenant. No cache survives promotion. */
export function createWebsiteOrigin(source:Source,storage:Pick<StorageAdapter,'get'>,bindings:readonly Binding[]){
 if(!Array.isArray(bindings)||!bindings.length||bindings.length>100)throw Error('Invalid origin bindings.');
 const hosts=new Map<string,Binding>();
 for(const b of bindings){
  if(!validDomain(b.host)||hosts.has(b.host)||!b.scope.projectId||!b.scope.tenantId||!['development','staging','production'].includes(b.scope.environment))throw Error('Invalid origin binding.');
  if(b.preview!==undefined&&(!source.selectedPreview||b.scope.environment==='production'||!b.previewSuffix||b.host!==previewHostname(JSON.stringify([b.scope.projectId,b.scope.tenantId,b.scope.environment]),b.preview,b.previewSuffix)))throw Error('Invalid preview origin binding.');
  hosts.set(b.host,structuredClone(b));
 }
 storage=bindArtifactReader(storage,[...new Map(bindings.map(b=>[artifactNamespace(b.scope),b.scope])).values()]);
 let inFlight=0;
 async function handle(req:IncomingMessage,res:ServerResponse){
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  const fail=(status:number)=>{res.statusCode=status;res.end();};
  if(req.method!=='GET'&&req.method!=='HEAD'){res.setHeader('Allow','GET, HEAD');return fail(405);}
  const host=req.headers.host??'',binding=hosts.get(host);
  if(!binding)return fail(404);
  const {scope,preview}=binding;
  const raw=(req.url??'').split('?')[0]!;
  if(!raw.startsWith('/')||raw.startsWith('//')||raw.includes('%')||raw.includes('\\')||raw.length>241)return fail(400);
  let path:string;
  try{path=relativePath(raw==='/'?'index.html':raw.endsWith('/')?raw.slice(1)+'index.html':raw.slice(1));}catch{return fail(400);}
  const ext=path.split('.').at(-1)?.toLowerCase()??'';
  if(!Object.hasOwn(types,ext))return fail(404);
  if(inFlight>=32)return fail(503);
  inFlight++;
  try{
   const release=preview===undefined?await source.selectedRelease(scope):await source.selectedPreview!(scope,preview);
   if(!release||release.status!=='ready'||release.plan.preview!==(preview??null)||!release.manifest||!release.artifactPrefix)return fail(404);
   const manifest=artifactManifest(release.manifest.files),prefix=release.artifactPrefix,parts=prefix.split('/');
   if(manifest.digest!==release.manifest.digest||parts.length!==5||parts[0]!=='flow'||parts[1]!==release.id||!/^[a-f0-9-]{36}$/.test(parts[2]??'')||parts[3]!==manifest.digest||parts[4]!=='')return fail(503);
   const file=manifest.files.find(f=>f.path===path);
   if(!file)return fail(404);
   if(file.bytes>10*1024*1024)return fail(503);
   const object=await storage.get(artifactNamespace(scope),prefix+path);
   if(!object||object.data.byteLength!==file.bytes||sha256(object.data)!==file.sha256)return fail(503);
   // A close or promotion can occur while object storage is reading. Never send stale preview bytes.
   const current=preview===undefined?await source.selectedRelease(scope):await source.selectedPreview!(scope,preview);
   if(!current||current.status!=='ready'||current.id!==release.id||current.plan.preview!==(preview??null)||current.artifactPrefix!==prefix||current.manifest?.digest!==manifest.digest)return fail(404);
   res.statusCode=200;res.setHeader('Content-Type',types[ext]!);res.setHeader('Content-Length',file.bytes);
   res.setHeader('ETag','"'+file.sha256+'"');
   res.end(req.method==='HEAD'?undefined:Buffer.from(object.data));
  }catch{if(!res.headersSent)fail(503);else res.destroy();}finally{inFlight--;}
 }
 const server=createServer((req,res)=>{void handle(req,res);});
 server.headersTimeout=10000;server.requestTimeout=15000;server.setTimeout(20000,s=>s.destroy());
 return server;
}
