import {Router,raw} from 'express';
import type {Request,Response} from 'express';
import {randomUUID} from 'node:crypto';
import type {Repositories} from '../../db/contracts.ts';
import type {Json} from '../../../shared/contracts.ts';
import {safePath,methods} from '../../../shared/harbor.ts';
import type {HarborRequest,HarborResponse} from '../../../shared/harbor.ts';
import {validName,jsonObject} from '../../../shared/validation.ts';
import {asyncRoute,HttpError} from '../../app/errors.ts';
import {authenticate} from './auth.ts';
import {applicable,normalizedIp,securityDecision,termination,transform,permittedHeader} from './policies.ts';
import {LoadBalancer} from './load-balancer.ts';
import type {HarborUpstreams} from './upstream.ts';
import type {Scope,Route} from './repository.ts';
function requestInput(req:Request,upstreams:HarborUpstreams):HarborRequest{
 const index=req.url.indexOf('?'),path=index<0?req.url:req.url.slice(0,index),queryRaw=index<0?'':req.url.slice(index+1);if(!safePath(path)||queryRaw.length>4096||!methods.some(m=>m===req.method))throw new HttpError(400,'invalid_gateway_path');
 const query:Record<string,string>=Object.create(null);for(const [k,v] of new URLSearchParams(queryRaw)){if(!/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(k)||['__proto__','constructor','prototype'].includes(k)||Object.hasOwn(query,k)||v.length>512||Object.keys(query).length>=50)throw new HttpError(400,'invalid_gateway_query');query[k]=v;}
 const headers:Record<string,string>=Object.create(null);for(const [k,v] of Object.entries(req.headers))if(typeof v==='string'&&v.length<=8192)headers[k]=v;
 const bytes=Buffer.isBuffer(req.body)?req.body.length:0;let body:Json|undefined;
 if(bytes){if(!/^application\/json(?:;|$)/i.test(headers['content-type']??'')||req.method==='GET'||req.method==='HEAD')throw new HttpError(415,'gateway_json_required');try{const parsed:unknown=JSON.parse(req.body.toString('utf8'));if(!jsonObject(parsed))throw Error();body=parsed;}catch{throw new HttpError(400,'invalid_gateway_json');}}
 const ip=normalizedIp(req.socket.remoteAddress??'');return {method:req.method,path,headers,query,body,ip,country:upstreams.country(ip),bytes};
}
function send(res:Response,out:HarborResponse){res.set('Cache-Control','no-store');for(const [k,v] of Object.entries(out.headers))if(permittedHeader(k)&&k!=='content-type'&&k!=='accept'&&k!=='accept-language'&&k!=='user-agent')res.set(k,v);if(out.headers.location)res.set('Location',out.headers.location);res.status(out.status);if(out.body!==undefined)res.json(out.body);else if(out.raw)res.type(out.headers['content-type']==='text/plain'?'text/plain':'application/octet-stream').send(Buffer.from(out.raw));else res.end();}
export async function refreshHealth(repos:Repositories,upstreams:HarborUpstreams,scope:Scope,route:Route){const rows=await Promise.all(route.targets.map(async target=>{const healthy=!target.healthCheck||await upstreams.probe(scope,target.binding);await repos.harbor.setHealth(scope,route.id,target.binding,healthy);return {binding:target.binding,healthy};}));return rows;}
export function gatewayRouter(repos:Repositories,upstreams:HarborUpstreams){
 const router=Router(),balance=new LoadBalancer();let running=0;const maxConcurrent=64;
 router.use('/:tenantId/:projectId',raw({type:()=>true,limit:'256kb',inflate:false}),asyncRoute(async(req,res)=>{
 const {tenantId,projectId}=req.params;if(!validName(tenantId)||!validName(projectId))throw new HttpError(404,'gateway_project_not_found');
 const scope={tenantId,projectId},start=Date.now(),requestId=String(res.locals.requestId??randomUUID());let routeId:string|null=null,binding:string|null=null,status=500,code='gateway_internal_error',release:(()=>void)|undefined,entered=false;
 try{
 if(running>=maxConcurrent)throw new HttpError(503,'gateway_capacity');running++;entered=true;
 if(!(await repos.identity.tenantStatus(tenantId)).active||!await repos.harborProjects.rows.findOne({tenantId,id:{$eq:projectId},status:'active'}))throw new HttpError(404,'gateway_project_not_found');
 const input=requestInput(req,upstreams),route=await repos.harbor.match(scope,input.path,input.method);if(!route)throw new HttpError(404,'gateway_route_not_found');routeId=route.id;
 const rules=applicable(await repos.harbor.rules.find({...scope,active:true}).limit(200).toArray(),route.id),security=securityDecision(input,rules);
 if(security.status!==200)throw new HttpError(security.status,security.code);
 const identity=await authenticate(repos.harbor,repos,scope,route,input.headers);
 const limits=route.rateLimit,subject=limits.strategy==='consumer'?'consumer:'+identity.consumerId:limits.strategy==='route'?'route':'ip:'+input.ip;
 if(limits.enabled||security.throttled){const rate=await repos.harbor.rate(scope,route.id,subject,security.throttled?Math.min(limits.maxRequests,10):limits.maxRequests,limits.windowMs);res.set('X-RateLimit-Remaining',String(rate.remaining));if(!rate.allowed){res.set('Retry-After',String(rate.retryAfter));throw new HttpError(429,'gateway_rate_limited');}}
 if(identity.keyId&&identity.rateLimit){const limit=identity.rateLimit,rate=await repos.harbor.rate(scope,route.id,'key:'+identity.keyId,limit.maxRequests,limit.windowMs);if(!rate.allowed){res.set('Retry-After',String(rate.retryAfter));throw new HttpError(429,'gateway_key_rate_limited');}}
 const terminal=termination(input,rules);if(terminal){status=terminal.status;code='gateway_terminated';send(res,terminal);return;}
 // Credentials, cookies, forwarded IP and untrusted host never reach the upstream or transformation engine.
 const cleaned={...input,headers:Object.fromEntries(Object.entries(input.headers).filter(([k])=>permittedHeader(k)))};
 const transformed=transform(cleaned,rules,'request');if(route.stripPath&&route.path!=='/'&&(transformed.path===route.path||transformed.path.startsWith(route.path+'/')))transformed.path=transformed.path.slice(route.path.length)||'/';
 const health=await repos.harbor.health.find({...scope,routeId:route.id}).limit(10).toArray();
 const targets=route.targets.filter(t=>upstreams.ids(scope).has(t.binding)&&(!t.healthCheck||!health.some(h=>h.binding===t.binding&&!h.healthy)));
 const selection=balance.select(JSON.stringify([tenantId,projectId,route.id,route.revision]),targets,route.algorithm,input.ip);release=selection.release;binding=selection.target.binding;
 let response:HarborResponse;
 try{response=await upstreams.execute(scope,binding,transformed,route.timeout);if(selection.target.healthCheck)await repos.harbor.setHealth(scope,route.id,binding,response.status<500);}catch(err){if(selection.target.healthCheck)await repos.harbor.setHealth(scope,route.id,binding,false);throw err;}
 const output=transform(response,rules,'response');status=output.status;code='gateway_forwarded';send(res,output);
 }catch(err){const failure=err instanceof HttpError?err:new HttpError(503,'gateway_unavailable');status=failure.status;code=failure.code;if(!res.headersSent)res.status(status).set('Cache-Control','no-store').json({error:code,requestId});}
 finally{release?.();if(entered)running--;if(routeId)try{await repos.harbor.log({...scope,id:requestId,routeId,method:req.method,status,code,binding,durationMs:Math.max(0,Date.now()-start)});}catch{console.error('Harbor request log persistence failed');}}
 }));
 return router;
}
