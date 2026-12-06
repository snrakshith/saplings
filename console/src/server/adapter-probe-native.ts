import {DatabaseSync} from 'node:sqlite';
import {isAbsolute} from 'node:path';
import {statSync,realpathSync} from 'node:fs';
import type {AdapterProbe} from './adapter-governance.js';
const key=/^[a-z0-9][a-z0-9-]{0,79}$/;
const ref=/^(?:env:[A-Z_][A-Z0-9_]{0,79}|host:[a-zA-Z_][a-zA-Z0-9_.-]{0,79})$/;
type Scope={project:string;tenant:string;environment:string};
type RegistryEntry={refs:Readonly<Record<string,string>>;check:(signal:AbortSignal)=>Promise<'healthy'|'unavailable'|'unauthorized'|'timeout'>};
const identity=(s:Scope,id:string)=>JSON.stringify([s.project,s.tenant,s.environment,id]);
const exact=(a:Readonly<Record<string,string>>,b:Readonly<Record<string,string>>)=>Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([k,v])=>Object.hasOwn(b,k)&&b[k]===v);
const email=/^[^\s@]+@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})$/;
/** Explicit host bindings; no dynamic import, caller URL, arbitrary SQL or secret
 * resolution from browser data. More provider types require registered code.
 * Connectivity is an observation, not permission to dispatch customer messages. */
export function nativeAdapterProbe(input:unknown,env:Readonly<Record<string,string|undefined>>=process.env,send=fetch):AdapterProbe {
 if(!Array.isArray(input)||!input.length||input.length>100)throw Error('Invalid live adapter registry');
 const entries=new Map<string,RegistryEntry>();
 for(const b of input){
  if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).sort().join(',')!=='adapter,bindings,environment,project,tenant'||
    typeof b.project!=='string'||typeof b.tenant!=='string'||!key.test(b.project)||!key.test(b.tenant)||!['development','staging','production','test'].includes(b.environment)||
    !['sqlite','resend'].includes(b.adapter)||!b.bindings||typeof b.bindings!=='object'||Array.isArray(b.bindings)||
    Object.values(b.bindings).some(v=>typeof v!=='string'||!ref.test(v)))throw Error('Invalid live adapter binding');
  const id=identity(b,b.adapter);if(entries.has(id))throw Error('Duplicate live adapter binding');
  const refs=Object.freeze({...b.bindings}) as Readonly<Record<string,string>>;
  const value=(field:string)=>{const name=refs[field];if(!name?.startsWith('env:SAPLINGS_ADAPTER_'))throw Error('Dedicated host adapter environment reference required');const actual=env[name.slice(4)];if(!actual)throw Error('Live adapter binding unavailable');return actual;};
  if(b.adapter==='sqlite'){
   if(Object.keys(refs).join(',')!=='filename')throw Error('Invalid SQLite adapter binding');
   const path=value('filename');if(!isAbsolute(path)||path===':memory:')throw Error('Existing durable SQLite file required');
   // Capture the configured file identity; never initialize or create a database in a probe.
   const real=realpathSync(path),stat=statSync(real);if(!stat.isFile())throw Error('SQLite binding is not a file');
   entries.set(id,{refs,check:async signal=>{
    signal.throwIfAborted();const current=statSync(real);if(current.dev!==stat.dev||current.ino!==stat.ino||realpathSync(path)!==real)return 'unavailable';
    const db=new DatabaseSync(real,{readOnly:true});
    try{db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=250;');db.prepare('SELECT tenant_id, collection, id, body FROM sapling_records LIMIT 0').all();return 'healthy';}finally{db.close();}
   }});
  }else{
   if(Object.keys(refs).sort().join(',')!=='apiKey,authorize,from'||refs.authorize!=='host:tenant-notification-authorizer')throw Error('Invalid Resend adapter binding');
   const from=value('from'),match=from.match(email),credential=value('apiKey');
   if(!match||!/^\S{16,4096}$/.test(credential))throw Error('Invalid Resend credential or sender');
   const domain=match[1]!.toLowerCase();
   entries.set(id,{refs,check:async signal=>{
    const response=await send('https://api.resend.com/domains',{method:'GET',redirect:'error',signal,headers:{authorization:'Bearer '+credential,accept:'application/json'}});
    if(response.status===401||response.status===403){await response.body?.cancel();return 'unauthorized';}
    if(!response.ok||!response.body||!response.headers.get('content-type')?.startsWith('application/json')){await response.body?.cancel();return 'unavailable';}
    const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
    try{for(;;){const result=await reader.read();if(result.done)break;size+=result.value.length;if(size>65536){await reader.cancel();return 'unavailable';}chunks.push(result.value);}}finally{reader.releaseLock();}
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    // Only positive evidence from the bounded page establishes the sender domain.
    return Array.isArray(data.data)&&data.data.some((d:unknown)=>!!d&&typeof d==='object'&&'name' in d&&typeof d.name==='string'&&d.name.toLowerCase()===domain&&'status' in d&&d.status==='verified')?'healthy':'unavailable';
   }});
  }
 }
 return {mode:'live',async resolve(s,id,bindings,signal){signal.throwIfAborted();const b=entries.get(identity(s,id));return Boolean(b&&exact(b.refs,bindings));},async probe(s,id,bindings,signal){
  const b=entries.get(identity(s,id));if(!b||!exact(b.refs,bindings))return 'unauthorized';
  try{signal.throwIfAborted();return await b.check(signal);}catch{return signal.aborted?'timeout':'unavailable';}
 }};
}
