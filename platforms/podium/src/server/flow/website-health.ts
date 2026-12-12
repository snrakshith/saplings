import {lookup} from 'node:dns/promises';
import {request} from 'node:https';
import {request as httpRequest} from 'node:http';
import {createHash} from 'node:crypto';
import {publicWebhookAddress} from '@saplings/sdk/webhooks';
import type {WebsiteScope,WebsiteRelease} from '../../shared/website-delivery.js';
import {artifactManifest,validDomain,previewHostname} from './website-plan.js';
type Binding={scope:WebsiteScope;domain:string;preview?:string;previewSuffix?:string;requireHttpsRedirect?:boolean};
type Source={selectedRelease(scope:WebsiteScope):WebsiteRelease|null|Promise<WebsiteRelease|null>;selectedPreview(scope:WebsiteScope,preview:string):WebsiteRelease|null|Promise<WebsiteRelease|null>};
type Result={status:'verified'|'unavailable'|'mismatch'|'selection-changed';checked:number;releaseId:string|null;at:number};
type Read=(host:string,address:string,path:string,bytes:number,signal:AbortSignal)=>Promise<{bytes:number;sha256:string}|null>;
type Redirect=(host:string,address:string,signal:AbortSignal)=>Promise<boolean>;
const key=(s:WebsiteScope)=>JSON.stringify([s.projectId,s.tenantId,s.environment]);
/** Pin validated public IPv4 addresses and preserve TLS hostname verification. No redirects or credentials. */
export const readWebsiteAsset:Read=(host,address,path,expected,signal)=>new Promise((resolve,reject)=>{
 if(!validDomain(host)||!publicWebhookAddress(address)||!Number.isSafeInteger(expected)||expected<0||expected>10*1024*1024)return reject(Error('Invalid probe target.'));
 const hash=createHash('sha256');let bytes=0;
 const req=request({hostname:address,family:4,servername:host,port:443,path,method:'GET',agent:false,rejectUnauthorized:true,signal,headers:{host,'accept-encoding':'identity','cache-control':'no-cache'}},res=>{
  if(res.statusCode!==200||res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'){res.destroy();return resolve(null);}
  res.on('data',(chunk:Buffer)=>{bytes+=chunk.length;if(bytes>expected){res.destroy();resolve(null);}else hash.update(chunk);});
  res.once('error',reject);res.once('aborted',()=>reject(Error('Probe response aborted.')));
  res.once('end',()=>resolve({bytes,sha256:hash.digest('hex')}));
 });
 req.once('error',reject);req.end();
});
/** Probe only the reviewed public host using its pinned address; do not follow redirects.
 * The dedicated CloudFront profile redirects GET to the same host/path over HTTPS. */
export const verifyWebsiteHttpsRedirect:Redirect=(host,address,signal)=>new Promise((resolve,reject)=>{
 if(!validDomain(host)||!publicWebhookAddress(address)||signal.aborted)return resolve(false);
 const req=httpRequest({hostname:address,family:4,port:80,path:'/index.html',method:'GET',agent:false,signal,headers:{host}},res=>{
  const valid=(res.statusCode===301||res.statusCode===308)&&res.headers.location==='https://'+host+'/index.html';
  res.destroy();resolve(valid);
 });
 req.once('error',reject);req.end();
});
/** Only administrator-configured domains can be probed. Recheck ownership and selected release before and after.
 * Probe all files within a 64MiB/1000-file budget; larger sites fail closed. */
export function createWebsiteHealthProbe(config:{bindings:readonly Binding[];source:Source;authorize(scope:WebsiteScope,domain:string):Promise<boolean>;verifyOwnership(scope:WebsiteScope,domain:string):Promise<boolean>;resolve?:typeof lookup;read?:Read;redirect?:Redirect}){
 const bindings=new Map<string,Binding>(),hosts=new Set<string>();
 for(const b of config.bindings){
  const id=key(b.scope)+'|'+b.domain;
  if(!validDomain(b.domain)||/(^|\.)(localhost|local|internal|test|invalid)$/.test(b.domain)||bindings.has(id)||hosts.has(b.domain)||!['development','staging','production','test'].includes(b.scope.environment))throw Error('Invalid health binding.');
  if(b.preview!==undefined&&(b.scope.environment==='production'||!b.previewSuffix||b.domain!==previewHostname(key(b.scope),b.preview,b.previewSuffix)))throw Error('Invalid preview health binding.');
  bindings.set(id,structuredClone(b));hosts.add(b.domain);
 }
 if(!bindings.size||bindings.size>100)throw Error('Invalid health binding count.');
 return async(scope:WebsiteScope,domain:string,stop:AbortSignal):Promise<Result>=>{
  const b=bindings.get(key(scope)+'|'+domain);
  if(!b||stop.aborted||!await config.authorize(scope,domain))throw Error('Health probe denied.');
  let checked=0,releaseId:string|null=null;
  const result=(status:Result['status']):Result=>({status,checked,releaseId,at:Date.now()});
  const signal=AbortSignal.any([stop,AbortSignal.timeout(45000)]);
  const selected=()=>b.preview===undefined?config.source.selectedRelease(scope):config.source.selectedPreview(scope,b.preview);
  try{
   if(!await config.verifyOwnership(scope,domain))return result('unavailable');
   const release=await selected();if(!release||release.status!=='ready'||!release.manifest||!release.artifactPrefix||release.plan.preview!==(b.preview??null))return result('unavailable');
   releaseId=release.id;
   const manifest=artifactManifest(release.manifest.files);
   if(manifest.digest!==release.manifest.digest)return result('mismatch');
   if(manifest.files.length>1000||manifest.files.reduce((sum,f)=>sum+f.bytes,0)>64*1024*1024)return result('unavailable');
   const addresses=await (config.resolve??lookup)(domain,{all:true,family:4});
   if(signal.aborted||!addresses.length||addresses.some(a=>!publicWebhookAddress(a.address)))return result('unavailable');
   const address=addresses[0]!.address,read=config.read??readWebsiteAsset;
   if(b.requireHttpsRedirect===true&&!await (config.redirect??verifyWebsiteHttpsRedirect)(domain,address,signal))return result('mismatch');
   for(const f of manifest.files){
    if(signal.aborted||f.bytes>10*1024*1024)return result('unavailable');
    const observed=await read(domain,address,'/'+f.path,f.bytes,signal);
    if(!observed)return result('unavailable');
    if(observed.bytes!==f.bytes||observed.sha256!==f.sha256)return result('mismatch');
    checked++;
   }
   if(signal.aborted||!await config.authorize(scope,domain)||!await config.verifyOwnership(scope,domain)||signal.aborted)return result('unavailable');
   const current=await selected();
   if(current?.id!==release.id||current.status!=='ready'||current.plan.preview!==(b.preview??null)||current.artifactPrefix!==release.artifactPrefix||current.manifest?.digest!==manifest.digest)return result('selection-changed');
   return result(signal.aborted?'unavailable':'verified');
  }catch{return result('unavailable');}
 };
}
