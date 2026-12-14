import {BlockList,isIP} from 'node:net';
import {jsonObject} from '../../../shared/validation.ts';
import {safePath,integer} from '../../../shared/harbor.ts';
import type {HarborRequest,HarborResponse,RuleInput} from '../../../shared/harbor.ts';
import type {Json,JsonObject} from '../../../shared/contracts.ts';
import {HttpError} from '../../app/errors.ts';
const invalid=()=>{throw new HttpError(400,'invalid_gateway_rule');};
const text=(v:unknown,max=256):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const field=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const headers=new Set(['accept','accept-language','content-type','user-agent','x-requested-with','x-harbor-version','x-harbor-tag']);
export const permittedHeader=(v:unknown):v is string=>typeof v==='string'&&(headers.has(v.toLowerCase())||/^x-app-[a-z0-9-]{1,50}$/.test(v.toLowerCase()));
export function normalizedIp(ip:string){return ip.startsWith('::ffff:')&&isIP(ip.slice(7))===4?ip.slice(7):ip;}
export function cidr(value:unknown):boolean{
 if(typeof value!=='string'||value.length>80)return false;const [ip,prefix,...rest]=value.split('/'),family=isIP(ip);return !!family&&!rest.length&&(prefix===undefined||/^\d{1,3}$/.test(prefix)&&Number(prefix)<=(family===4?32:128));
}
export function ipMatches(raw:string,entries:readonly string[]){
 const ip=normalizedIp(raw),family=isIP(ip);if(!family)return false;
 for(const entry of entries){const [address,prefix]=entry.split('/');if(!cidr(entry)||isIP(address)!==family)continue;const list=new BlockList(),type=family===4?'ipv4':'ipv6';if(prefix===undefined)list.addAddress(address,type);else list.addSubnet(address,Number(prefix),type);if(list.check(ip,type))return true;}return false;
}
const list=(v:unknown,check:(x:unknown)=>boolean,max=100):v is string[]=>Array.isArray(v)&&v.length>0&&v.length<=max&&v.every(check)&&new Set(v).size===v.length;
const fields=['ip','user-agent','header','path','method','query-param','request-size','country'];
const operators=['equals','not-equals','contains','not-contains','in','not-in','greater-than','less-than'];
const operations=['add-header','remove-header','modify-header','add-body-field','remove-body-field','transform-body','rewrite-path','add-query-param','remove-query-param'];
export function validateRule(rule:RuleInput){
 const c=rule.config;
 if(rule.kind==='ip'){if(!['blacklist','whitelist'].includes(String(c.type))||!list(c.ips,cidr))invalid();}
 else if(rule.kind==='geo'){if(!['blacklist','whitelist'].includes(String(c.type))||!list(c.countries,x=>typeof x==='string'&&/^[A-Z]{2}$/.test(x)))invalid();}
 else if(rule.kind==='bot'){if(!['low','medium','high'].includes(String(c.sensitivity))||!['block','challenge','rate-limit','allow'].includes(String(c.action))||!Array.isArray(c.patterns)||c.patterns.length>30||!c.patterns.every(p=>jsonObject(p)&&text(p.pattern,100)&&['block','allow'].includes(String(p.action)))||!Array.isArray(c.whitelist)||c.whitelist.length>30||!c.whitelist.every(x=>text(x,100)))invalid();}
 else if(rule.kind==='termination'){
 if(!Array.isArray(c.conditions)||!c.conditions.length||c.conditions.length>20||!c.conditions.every(x=>jsonObject(x)&&fields.includes(String(x.field))&&operators.includes(String(x.operator))&&(!['header','query-param'].includes(String(x.field))||field(x.headerName))&&(typeof x.value==='string'||typeof x.value==='number'||Array.isArray(x.value)&&x.value.length<=30&&x.value.every(v=>typeof v==='string')))||!['terminate','redirect'].includes(String(c.action)))invalid();
 if(c.action==='redirect'){if(!safePath(c.redirectUrl)||![302,303,307,308].includes(Number(c.responseCode)))invalid();}
 else if(!integer(c.responseCode,400,599)||c.responseBody!==undefined&&!text(c.responseBody,2000))invalid();
 }else if(rule.kind==='transformation'){
 if(!['request','response'].includes(String(c.type))||!Array.isArray(c.actions)||!c.actions.length||c.actions.length>30)invalid();
 for(const a of c.actions as Json[]){if(!jsonObject(a)||!operations.includes(String(a.operation)))invalid();const x=a as JsonObject,op=String(x.operation);
 if(op.includes('header')){if(!permittedHeader(x.target)||op!=='remove-header'&&!text(x.value,512))invalid();}
 else if(op.includes('body')){if(typeof x.jsonPath!=='string'||!/^\$\.[A-Za-z_][A-Za-z0-9_-]*(?:\.[A-Za-z_][A-Za-z0-9_-]*){0,5}$/.test(x.jsonPath)||!x.jsonPath.slice(2).split('.').every(field)||op!=='remove-body-field'&&!Object.hasOwn(x,'value'))invalid();}
 else if(op==='rewrite-path'){if(c.type!=='request'||!safePath(x.target)||!safePath(x.replacement))invalid();}
 else if(c.type!=='request'||!field(x.target)||op==='add-query-param'&&!text(x.value,512))invalid();
 }
 }
 return rule;
}
type StoredRule=RuleInput&{id:string};
export const applicable=(rows:StoredRule[],routeId:string,now=Date.now())=>rows.filter(x=>x.active&&(x.routeId===null||x.routeId===routeId)&&(x.expiresAt===null||x.expiresAt>now)).sort((a,b)=>b.priority-a.priority||Number(b.routeId!==null)-Number(a.routeId!==null)||a.id.localeCompare(b.id));
/** Original blacklist/whitelist, country and bot confidence rules; deny wins, unknown geo fails closed. */
export function securityDecision(req:HarborRequest,rules:StoredRule[]){
 let throttled=false;
 for(const kind of ['ip','geo'] as const){
 const relevant=rules.filter(r=>r.kind===kind);
 if(kind==='geo'&&relevant.length&&!req.country)return {status:503,code:'geo_unavailable',throttled};
 const match=(r:StoredRule)=>kind==='ip'?ipMatches(req.ip,r.config.ips as string[]):(r.config.countries as string[]).includes(req.country??'');
 if(relevant.some(r=>r.config.type==='blacklist'&&match(r)))return {status:403,code:kind+'_blocked',throttled};
 const allow=relevant.filter(r=>r.config.type==='whitelist');if(allow.length&&!allow.some(match))return {status:403,code:kind+'_not_allowed',throttled};
 }
 const ua=req.headers['user-agent']??'';
 for(const r of rules.filter(x=>x.kind==='bot')){
 const c=r.config;if((c.whitelist as string[]).some(x=>ua.toLowerCase().includes(x.toLowerCase())))continue;
 let confidence=0;
 for(const p of c.patterns as JsonObject[])if(ua.toLowerCase().includes(String(p.pattern).toLowerCase()))confidence+=p.action==='block'?50:-20;
 confidence+=['accept','accept-language','accept-encoding'].filter(h=>!req.headers[h]).length*15;
 if(!ua||ua.length<10||/bot|crawler|spider|scraper/i.test(ua))confidence+=30;
 const threshold=c.sensitivity==='low'?80:c.sensitivity==='high'?40:60;
 if(confidence<threshold||c.action==='allow')continue;
 if(c.action==='rate-limit'){throttled=true;continue;}
 return {status:c.action==='challenge'?429:403,code:c.action==='challenge'?'bot_challenge_required':'bot_blocked',throttled};
 }
 return {status:200,code:'allowed',throttled};
}
function compare(actual:unknown,op:string,expected:unknown){
 if(actual===undefined||actual===null)return false;
 switch(op){case 'equals':return String(actual)===String(expected);case 'not-equals':return String(actual)!==String(expected);case 'contains':return String(actual).toLowerCase().includes(String(expected).toLowerCase());case 'not-contains':return !String(actual).toLowerCase().includes(String(expected).toLowerCase());case 'in':return Array.isArray(expected)&&expected.includes(actual);case 'not-in':return Array.isArray(expected)&&!expected.includes(actual);case 'greater-than':return Number(actual)>Number(expected);case 'less-than':return Number(actual)<Number(expected);default:return false;}
}
export function termination(req:HarborRequest,rules:StoredRule[]):HarborResponse|null{
 for(const r of rules.filter(x=>x.kind==='termination')){const c=r.config;
 const matched=(c.conditions as JsonObject[]).every(x=>{const actual=x.field==='ip'?req.ip:x.field==='user-agent'?req.headers['user-agent']:x.field==='header'?req.headers[String(x.headerName).toLowerCase()]:x.field==='path'?req.path:x.field==='method'?req.method:x.field==='query-param'?req.query[String(x.headerName)]:x.field==='request-size'?req.bytes:req.country;return compare(actual,String(x.operator),x.value);});
 if(matched)return {status:Number(c.responseCode),headers:c.action==='redirect'?{location:String(c.redirectUrl)}:{'content-type':'application/json'},body:c.action==='redirect'?undefined:{error:'request_terminated',message:c.responseBody??'Request terminated by policy'}};
 }return null;
}
function applyBody(body:Json|undefined,a:JsonObject){
 if(!jsonObject(body))return;const path=String(a.jsonPath).slice(2).split('.'),last=path.pop()!;let node=body;
 for(const key of path){if(!jsonObject(node[key]))return;node=node[key] as JsonObject;}
 if(a.operation==='remove-body-field')delete node[last];else if(a.operation==='add-body-field'||Object.hasOwn(node,last))node[last]=structuredClone(a.value);
}
export function transform<T extends HarborRequest|HarborResponse>(input:T,rules:StoredRule[],direction:'request'|'response'):T{
 const out=structuredClone(input);
 for(const rule of rules.filter(r=>r.kind==='transformation'&&r.config.type===direction))for(const a of rule.config.actions as JsonObject[]){
 const op=String(a.operation),key=String(a.target??'').toLowerCase();
 if(op==='remove-header')delete out.headers[key];
 else if(op==='add-header'||op==='modify-header'&&Object.hasOwn(out.headers,key))out.headers[key]=String(a.value);
 else if(op.includes('body'))applyBody(out.body,a);
 else if('path' in out&&op==='rewrite-path'&&(out.path===a.target||out.path.startsWith(String(a.target).replace(/\/$/,'')+'/'))){const next=String(a.replacement).replace(/\/$/,'')+out.path.slice(String(a.target).length);if(!safePath(next||'/'))throw new HttpError(400,'invalid_transformed_path');out.path=next||'/';}
 else if('query' in out&&op==='add-query-param')out.query[String(a.target)]=String(a.value);
 else if('query' in out&&op==='remove-query-param')delete out.query[String(a.target)];
 }
 return out;
}
