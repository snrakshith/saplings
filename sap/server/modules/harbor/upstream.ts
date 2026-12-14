import {request as httpsRequest} from 'node:https';
import {request as httpRequest} from 'node:http';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import type {HarborRequest,HarborResponse} from '../../../shared/harbor.ts';
import type {Json} from '../../../shared/contracts.ts';
import {safePath,slug} from '../../../shared/harbor.ts';
import {jsonObject,validName} from '../../../shared/validation.ts';
import {HttpError} from '../../app/errors.ts';
import {cidr,ipMatches,permittedHeader} from './policies.ts';
import type {Scope} from './repository.ts';
export type Binding=Scope&{id:string;origin:string;basePath:string;healthPath:string};
type Geo={country:string;cidrs:string[]};
type Send=(binding:Binding,input:HarborRequest,timeout:number)=>Promise<HarborResponse>;
const deniedRanges=['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3'];
export const publicIPv4=(ip:string)=>isIP(ip)===4&&!ipMatches(ip,deniedRanges);
const bindingKey=(s:Scope,id:string)=>JSON.stringify([s.tenantId,s.projectId,id]);
export function bindingInput(raw:unknown,local=false):Binding{
 if(!jsonObject(raw)||!validName(raw.tenantId)||!validName(raw.projectId)||!slug(raw.id)||typeof raw.origin!=='string'||raw.origin.length>255||!safePath(raw.basePath)||!safePath(raw.healthPath))throw Error('Invalid Harbor binding');
 const url=new URL(raw.origin),host=url.hostname;
 if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||(!local&&(url.protocol!=='https:'||url.port&&url.port!=='443'||isIP(host)!==0||!host.includes('.')||! /^[a-z0-9.-]+$/.test(host)||host.endsWith('.local')||host.endsWith('.internal')||host.endsWith('.localhost')))||(local&&(url.protocol!=='http:'||host!=='127.0.0.1')))throw Error('Invalid Harbor upstream origin');
 return {tenantId:raw.tenantId,projectId:raw.projectId,id:raw.id,origin:url.origin,basePath:raw.basePath,healthPath:raw.healthPath};
}
function parseGeo(raw:unknown):Geo[]{
 if(!Array.isArray(raw)||raw.length>200)throw Error('Invalid Harbor geo map');
 return raw.map(x=>{if(!jsonObject(x)||typeof x.country!=='string'||!/^[A-Z]{2}$/.test(x.country)||!Array.isArray(x.cidrs)||!x.cidrs.length||x.cidrs.length>100||!x.cidrs.every(cidr))throw Error('Invalid Harbor geo map');return {country:x.country,cidrs:x.cidrs as string[]};});
}
export class HarborUpstreams{
 readonly bindings:ReadonlyMap<string,Binding>;readonly geo:Geo[];readonly send:Send;
 constructor(rows:Binding[],geo:Geo[],send:Send){const map=new Map(rows.map(b=>[bindingKey(b,b.id),b]));if(map.size!==rows.length||rows.length>200)throw Error('Duplicate or excessive Harbor upstreams');this.bindings=map;this.geo=geo;this.send=send;}
 static configured(env:NodeJS.ProcessEnv){const raw:unknown=JSON.parse(env.SAP_HARBOR_UPSTREAMS??'[]');if(!Array.isArray(raw))throw Error('Invalid Harbor upstreams');return new HarborUpstreams(raw.map(x=>bindingInput(x)),parseGeo(JSON.parse(env.SAP_HARBOR_GEO_MAP??'[]')),secureSend);}
 /** Explicit local fixture constructor for integration tests. Never selected by environment. */
 static localFixture(rows:unknown[],geo:unknown=[]){return new HarborUpstreams(rows.map(x=>bindingInput(x,true)),parseGeo(geo),localSend);}
 ids(scope:Scope){return new Set([...this.bindings.values()].filter(b=>b.tenantId===scope.tenantId&&b.projectId===scope.projectId).map(b=>b.id));}
 country(ip:string){const matches=this.geo.filter(r=>ipMatches(ip,r.cidrs));return new Set(matches.map(r=>r.country)).size===1?matches[0].country:null;}
 async execute(scope:Scope,id:string,input:HarborRequest,timeout:number){const binding=this.bindings.get(bindingKey(scope,id));if(!binding)throw new HttpError(503,'gateway_upstream_unconfigured');return this.send(binding,input,timeout);}
 async probe(scope:Scope,id:string){const b=this.bindings.get(bindingKey(scope,id));if(!b)return false;try{const res=await this.send({...b,basePath:'/'},{method:'GET',path:b.healthPath,headers:{accept:'application/json'},query:{},body:undefined,ip:'',country:null,bytes:0},3000);return res.status>=200&&res.status<300;}catch{return false;}}
}
const bounded=async<T>(work:Promise<T>,ms:number):Promise<T>=>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([work,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new HttpError(504,'gateway_upstream_timeout')),ms);})]);}finally{if(timer)clearTimeout(timer);}};
async function secureSend(b:Binding,input:HarborRequest,timeout:number){
 const start=Date.now(),url=new URL(b.origin),addresses=await bounded(lookup(url.hostname,{all:true,family:4}),Math.min(timeout,3000)).catch(()=>{throw new HttpError(502,'gateway_dns_unavailable');});
 if(!addresses.length||addresses.some(x=>!publicIPv4(x.address)))throw new HttpError(502,'gateway_upstream_address_denied');
 const remaining=timeout-(Date.now()-start);if(remaining<=0)throw new HttpError(504,'gateway_upstream_timeout');
 return sendPinned(b,input,remaining,addresses[0].address,false);
}
async function localSend(b:Binding,input:HarborRequest,timeout:number){return sendPinned(b,input,timeout,'127.0.0.1',true);}
function sendPinned(b:Binding,input:HarborRequest,timeout:number,address:string,local:boolean):Promise<HarborResponse>{
 if(!safePath(input.path)||!safePath(b.basePath))throw new HttpError(400,'invalid_gateway_path');
 const url=new URL(b.origin),path=(b.basePath==='/'?'':b.basePath.replace(/\/$/,''))+input.path;
 const query=new URLSearchParams(input.query).toString();if(query.length>4096)throw new HttpError(400,'gateway_query_limit');
 const payload=input.body===undefined?undefined:Buffer.from(JSON.stringify(input.body));if(payload&&payload.length>262144)throw new HttpError(413,'gateway_body_limit');
 const headers:Record<string,string>={host:url.host,accept:'application/json, text/plain', 'accept-encoding':'identity'};
 for(const [k,v] of Object.entries(input.headers))if(permittedHeader(k)&&k!=='content-type'&&k!=='user-agent'&&v.length<=2048)headers[k]=v;
 if(payload){headers['content-type']='application/json';headers['content-length']=String(payload.length);}
 return new Promise((resolve,reject)=>{
 const request=(local?httpRequest:httpsRequest)({protocol:url.protocol,hostname:address,port:url.port||443,servername:url.hostname,method:input.method,path:path+(query?'?'+query:''),headers,agent:false,...(!local?{rejectUnauthorized:true}:{}),maxHeaderSize:16384},res=>{
 const status=res.statusCode??502;if(status>=300&&status<400){res.destroy();reject(new HttpError(502,'gateway_upstream_redirect_denied'));return;}
 const chunks:Buffer[]=[];let size=0;res.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>1048576){res.destroy();request.destroy();reject(new HttpError(502,'gateway_response_limit'));}else chunks.push(chunk);});
 res.on('error',()=>reject(new HttpError(502,'gateway_upstream_error')));
 res.on('end',()=>{const bytes=Buffer.concat(chunks),type=String(res.headers['content-type']??'').split(';')[0].trim().toLowerCase(),outHeaders:Record<string,string>={};for(const [k,v] of Object.entries(res.headers))if(permittedHeader(k)&&typeof v==='string'&&v.length<=2048)outHeaders[k]=v;
 if(type==='application/json'||type.endsWith('+json')){try{const parsed:unknown=JSON.parse(bytes.toString('utf8'));if(parsed!==null&&typeof parsed==='object'&&!Array.isArray(parsed)&&!jsonObject(parsed))throw Error();resolve({status,headers:{...outHeaders,'content-type':'application/json'},body:parsed as Json});}catch{reject(new HttpError(502,'gateway_invalid_json'));}}
 else if(type==='text/plain'||type==='application/octet-stream'||!bytes.length)resolve({status,headers:{...outHeaders,'content-type':type==='text/plain'?'text/plain':'application/octet-stream'},body:undefined,raw:bytes});
 else reject(new HttpError(502,'gateway_response_type_denied'));
 });
 });
 const timer=setTimeout(()=>{request.destroy();reject(new HttpError(504,'gateway_upstream_timeout'));},timeout);
 request.on('close',()=>clearTimeout(timer));request.on('error',()=>reject(new HttpError(502,'gateway_upstream_error')));request.end(payload);
 });
}
