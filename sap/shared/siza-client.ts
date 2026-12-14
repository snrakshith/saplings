import {validName} from './validation.ts';
import type {ConfigVersion} from './contracts.ts';
/** Server-side client. Never bundle a service credential in public frontend code. */
export function createSizaClient(options:{baseUrl:string;token:string;timeoutMs?:number;fetch?:typeof fetch}){
 const base=new URL(options.baseUrl);
 if(base.username||base.password||base.search||base.hash||base.pathname!=='/'||(base.protocol!=='https:'&&!(base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname))))throw new Error('SDK requires an HTTPS origin or local loopback');
 const timeout=options.timeoutMs??5000;
 if(!Number.isInteger(timeout)||timeout<100||timeout>30000)throw new Error('Invalid SDK timeout');
 if(!/^[A-Za-z0-9_-]{43}$/.test(options.token))throw new Error('Invalid SDK credential');
 const request=async<T>(path:string,body?:unknown):Promise<T>=>{
  const response=await (options.fetch??fetch)(new URL('/api/sdk/siza'+path,base),{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout),headers:{Authorization:'Bearer '+options.token,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
  if(!response.ok)throw new Error('Siza SDK request failed ('+response.status+')');
  return await response.json() as T;
 };
 return {
  config(name:string){if(!validName(name))throw new Error('Invalid configuration name');return request<ConfigVersion>('/config/'+encodeURIComponent(name));},
  async flagByName(name:string,account:string,attributes:Record<string,string>={},fallback=false){
   try{if(!validName(name)||!validName(account))throw new Error('Invalid evaluation identity');return (await request<{enabled:boolean}>('/flags/by-name/evaluate',{name,account,attributes})).enabled===true;}catch{return fallback;}
  },
  async flag(id:string,account:string,attributes:Record<string,string>={},fallback=false){
   try{if(!validName(id)||!validName(account))throw new Error('Invalid evaluation identity');return (await request<{enabled:boolean}>('/flags/'+encodeURIComponent(id)+'/evaluate',{account,attributes})).enabled===true;}catch{return fallback;}
  },
 };
}
