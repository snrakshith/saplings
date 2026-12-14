import {jsonObject,validName} from './validation.ts';
import type {Json,JsonObject} from './contracts.ts';
export const methods=['GET','POST','PUT','DELETE','PATCH','OPTIONS','HEAD'] as const;
export const algorithms=['round-robin','least-connections','ip-hash','weighted-round-robin'] as const;
export const authModes=['none','api-key','basic','jwt','session'] as const;
export type Method=typeof methods[number];export type Algorithm=typeof algorithms[number];export type AuthMode=typeof authModes[number];
export type Target={binding:string;weight:number;healthCheck:boolean};
export type RouteInput={name:string;path:string;methods:Method[];targets:Target[];algorithm:Algorithm;stripPath:boolean;timeout:number;active:boolean;auth:AuthMode;rateLimit:{enabled:boolean;maxRequests:number;windowMs:number;strategy:'ip'|'consumer'|'route'}};
export type ConsumerInput={name:string;email:string;tags:string[];active:boolean;routes:string[];sessionUserId?:string;jwtPublicKey?:string};
export const ruleKinds=['ip','geo','bot','termination','transformation'] as const;
export type RuleKind=typeof ruleKinds[number];
export type RuleInput={name:string;kind:RuleKind;routeId:string|null;priority:number;active:boolean;expiresAt:number|null;config:JsonObject};
export const slug=(x:unknown):x is string=>typeof x==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(x);
const text=(x:unknown,max=120):x is string=>typeof x==='string'&&!!x.trim()&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
export const integer=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
export function safePath(x:unknown):x is string{return typeof x==='string'&&x.length<=1024&&/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(x)&&!x.split('/').some(s=>s==='.'||s==='..')&&!x.includes('//');}
const uniqueStrings=(x:unknown,max:number,check:(v:unknown)=>v is string):x is string[]=>Array.isArray(x)&&x.length<=max&&x.every(check)&&new Set(x).size===x.length;
export function routeInput(raw:unknown):RouteInput|null{
 if(!jsonObject(raw)||!text(raw.name)||!safePath(raw.path)||raw.path!=='/'&&raw.path.endsWith('/')||!Array.isArray(raw.methods)||!raw.methods.length||raw.methods.length>7||!raw.methods.every(x=>methods.some(m=>m===x))||new Set(raw.methods).size!==raw.methods.length||!Array.isArray(raw.targets)||!raw.targets.length||raw.targets.length>10||!algorithms.some(x=>x===raw.algorithm)||!authModes.some(x=>x===raw.auth)||typeof raw.stripPath!=='boolean'||typeof raw.active!=='boolean'||!integer(raw.timeout,100,30000)||!jsonObject(raw.rateLimit))return null;
 const rate=raw.rateLimit;if(typeof rate.enabled!=='boolean'||!integer(rate.maxRequests,1,10000)||!integer(rate.windowMs,1000,3600000)||!['ip','consumer','route'].includes(String(rate.strategy))||raw.auth==='none'&&rate.strategy==='consumer')return null;
 const targets:Target[]=[];for(const t of raw.targets){if(!jsonObject(t)||!slug(t.binding)||!integer(t.weight,1,100)||typeof t.healthCheck!=='boolean'||targets.some(x=>x.binding===t.binding))return null;targets.push({binding:t.binding,weight:t.weight,healthCheck:t.healthCheck});}
 return {name:raw.name.trim(),path:raw.path,methods:raw.methods as Method[],targets,algorithm:raw.algorithm as Algorithm,stripPath:raw.stripPath,timeout:raw.timeout,active:raw.active,auth:raw.auth as AuthMode,rateLimit:{enabled:rate.enabled,maxRequests:rate.maxRequests,windowMs:rate.windowMs,strategy:rate.strategy as RouteInput['rateLimit']['strategy']}};
}
export function consumerInput(raw:unknown):ConsumerInput|null{
 if(!jsonObject(raw)||!text(raw.name)||typeof raw.email!=='string'||raw.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.email)||typeof raw.active!=='boolean'||!uniqueStrings(raw.tags,20,(x):x is string=>text(x,40))||!uniqueStrings(raw.routes,100,validName)||raw.sessionUserId!==undefined&&!validName(raw.sessionUserId)||raw.jwtPublicKey!==undefined&&(typeof raw.jwtPublicKey!=='string'||raw.jwtPublicKey.length>4096))return null;
 return {name:raw.name.trim(),email:raw.email.toLowerCase(),tags:raw.tags,active:raw.active,routes:raw.routes,...(typeof raw.sessionUserId==='string'?{sessionUserId:raw.sessionUserId}:{}),...(typeof raw.jwtPublicKey==='string'?{jwtPublicKey:raw.jwtPublicKey}:{})};
}
export function ruleInput(raw:unknown):RuleInput|null{
 if(!jsonObject(raw)||!text(raw.name)||!ruleKinds.some(k=>k===raw.kind)||raw.routeId!==null&&!validName(raw.routeId)||!integer(raw.priority,0,1000)||typeof raw.active!=='boolean'||raw.expiresAt!==null&&!integer(raw.expiresAt,1,Number.MAX_SAFE_INTEGER)||!jsonObject(raw.config)||JSON.stringify(raw.config).length>20000)return null;
 return {name:raw.name.trim(),kind:raw.kind as RuleKind,routeId:raw.routeId as string|null,priority:raw.priority,active:raw.active,expiresAt:raw.expiresAt as number|null,config:raw.config};
}
export type HarborRequest={method:string;path:string;headers:Record<string,string>;query:Record<string,string>;body:Json|undefined;ip:string;country:string|null;bytes:number};
export type HarborResponse={status:number;headers:Record<string,string>;body:Json|undefined;raw?:Uint8Array};
