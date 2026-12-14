import {verify} from 'node:crypto';
import type {Repositories} from '../../db/contracts.ts';
import type {HarborRepository,Route,Scope} from './repository.ts';
import {HttpError} from '../../app/errors.ts';
import {jsonObject,validName} from '../../../shared/validation.ts';
export type GatewayIdentity={consumerId:string|null;keyId?:string;rateLimit?:{maxRequests:number;windowMs:number}|null};
const denied=()=>new HttpError(401,'gateway_auth_required');
function decode(value:string){if(!/^[A-Za-z0-9_-]+$/.test(value))throw denied();const bytes=Buffer.from(value,'base64url');if(bytes.toString('base64url')!==value)throw denied();const doc=JSON.parse(bytes.toString('utf8'));if(!jsonObject(doc))throw denied();return doc;}
export async function authenticate(repo:HarborRepository,repos:Repositories,scope:Scope,route:Route,headers:Record<string,string>):Promise<GatewayIdentity>{
 if(route.auth==='none')return {consumerId:null};
 const auth=headers.authorization??'';
 if(route.auth==='api-key'||route.auth==='basic'){
 let token='',username:string|undefined;
 if(route.auth==='api-key'){token=headers['x-api-key']??(auth.startsWith('Bearer ')?auth.slice(7):'');}
 else if(auth.startsWith('Basic ')&&auth.length<=512){const raw=auth.slice(6),bytes=Buffer.from(raw,'base64');if(bytes.toString('base64')!==raw)throw denied();const text=bytes.toString('utf8'),colon=text.indexOf(':');if(colon<1)throw denied();username=text.slice(0,colon);token=text.slice(colon+1);}
 const found=await repo.key(scope,route.id,token);if(!found||username!==undefined&&username!==found.consumer.id)throw denied();return {consumerId:found.consumer.id,keyId:found.key.id,rateLimit:found.key.rateLimit};
 }
 if(route.auth==='session'){
 if(!auth.startsWith('Bearer ')||auth.length>512)throw denied();const principal=await repos.identity.resolve(auth.slice(7));if(!principal||principal.tenantId!==scope.tenantId)throw denied();const consumer=await repo.consumers.findOne({...scope,sessionUserId:principal.userId,active:true,routes:route.id});if(!consumer)throw denied();return {consumerId:consumer.id};
 }
 if(!auth.startsWith('Bearer ')||auth.length>8192)throw denied();
 try{
 const [h,p,s,...rest]=auth.slice(7).split('.');if(!h||!p||!s||rest.length)throw denied();const header=decode(h),claims=decode(p),now=Math.floor(Date.now()/1000);
 if(header.alg!=='EdDSA'||header.typ!=='JWT'||Object.keys(header).some(k=>!['alg','typ'].includes(k))||!validName(claims.sub)||claims.iss!=='harbor:'+scope.tenantId+':'+scope.projectId||claims.aud!==route.id||typeof claims.exp!=='number'||!Number.isSafeInteger(claims.exp)||claims.exp<=now||claims.exp>now+3600||typeof claims.iat!=='number'||!Number.isSafeInteger(claims.iat)||claims.iat>now||claims.iat<now-3600||claims.nbf!==undefined&&(typeof claims.nbf!=='number'||claims.nbf>now))throw denied();
 const consumer=await repo.consumers.findOne({...scope,id:claims.sub,active:true,routes:route.id});if(!consumer?.jwtPublicKey||!/^[A-Za-z0-9_-]{86}$/.test(s)||!verify(null,Buffer.from(h+'.'+p),consumer.jwtPublicKey,Buffer.from(s,'base64url')))throw denied();return {consumerId:consumer.id};
 }catch{throw denied();}
}
