import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { createAdapterRuntime } from '@saplings/adapters';
import { InputError, object } from './input.js';

type Actor = { id: string; role: string; projects: readonly string[]; environments?: readonly string[] };
type Scope = { project: string; tenant: string; environment: string };
type Status = 'healthy' | 'unavailable' | 'unauthorized' | 'timeout';
type Definition = { id: string; category: string; package: string; entry: string; version: string; status: string; liveVerified: boolean; scope: string; requiredBindings: string[]; capabilityIds: string[] };
type Config = { version: string; runtime: 'node'; bindings: Record<string,string> };
type Revision = { revision: number; digest: string; config: Config; author: string; at: number };
type Head = { latest: number; active: number | null; revoked: number; lease: string | null; leaseUntil: number };
type Observation = { mode: 'fixture' | 'live'; sequence: number; revision: number; status: Status; at: number; durationMs: number; requestId: string };
export type AdapterProbe = {
  readonly mode: 'fixture' | 'live';
  /** Trusted host validates and resolves exact scoped references internally, never returns secrets. */
  resolve(scope: Scope, adapter: string, bindings: Readonly<Record<string,string>>, signal: AbortSignal): Promise<boolean>;
  /** Fixed host-owned connector; never receives a user URL or arbitrary operation. */
  probe(scope: Scope, adapter: string, bindings: Readonly<Record<string,string>>, signal: AbortSignal): Promise<Status>;
};
const key = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const ref = /^(?:env:[A-Z_][A-Z0-9_]{0,79}|host:[a-zA-Z_][a-zA-Z0-9_.-]{0,79})$/;
const field = /^[a-zA-Z][a-zA-Z0-9_]{0,79}$/;
const bindingField = /^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)*$/;
const sha = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const conflict = () => new InputError('Adapter configuration changed. Reload before continuing.',409);
function integer(value: unknown, min = 0) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) throw new InputError('Invalid revision or cursor.');
  return value;
}
function exact(input: unknown, fields: string[]) {
  const data = object(input);
  if (Object.keys(data).length !== fields.length || fields.some(k=>!Object.hasOwn(data,k))) throw new InputError('Invalid adapter request.');
  return data;
}
/** Project-wide Console grants are the outer boundary; every record also has an exact tenant and environment key. */
export class AdapterGovernance {
  private readonly definitions = new Map<string,Definition>();
  private readonly planned = new Map<string,{id:string;category:string;status:'planned';liveVerified:false;scope:string}>();
  private readonly runtime;
  constructor(private readonly db: DatabaseSync, catalog: unknown, version: string,
    private readonly host?: AdapterProbe, private readonly now = Date.now, private readonly timeoutMs = 5000, private readonly freshnessMs = 60000) {
    if (!/^\d+\.\d+\.\d+$/.test(version) || !Array.isArray(catalog) || catalog.length > 500 || !Number.isSafeInteger(freshnessMs) || freshnessMs<1 || freshnessMs>3600000) throw Error('Invalid trusted adapter catalog.');
    for (const item of catalog) {
      const v = object(item);
      if (v.status === 'planned') {
        if (typeof v.id!=='string'||!key.test(v.id)||typeof v.category!=='string'||!key.test(v.category)||this.planned.has(v.id)||this.definitions.has(v.id)) throw Error('Invalid planned adapter entry.');
        this.planned.set(v.id,{id:v.id,category:v.category,status:'planned',liveVerified:false,scope:typeof v.scope==='string'?v.scope.slice(0,1000):'Not registered for runtime use.'});
        continue;
      }
      if (v.status !== 'implemented' || !v.setup || v.package !== '@saplings/adapters') continue;
      const setup=object(v.setup);
      if (typeof v.id!=='string'||!key.test(v.id)||(this.definitions.has(v.id)||this.planned.has(v.id))||typeof v.category!=='string'||!key.test(v.category)||v.package!=='@saplings/adapters'||typeof v.entry!=='string'||!/^\.\/[a-z0-9/-]+$/.test(v.entry)||typeof v.scope!=='string'||v.scope.length>1000||typeof setup.symbol!=='string'||!field.test(setup.symbol)||!Array.isArray(setup.requiredBindings)||setup.requiredBindings.length>32||setup.requiredBindings.some(x=>typeof x!=='string'||x.length>80||!bindingField.test(x))||new Set(setup.requiredBindings).size!==setup.requiredBindings.length) throw Error('Invalid trusted adapter entry.');
      this.definitions.set(v.id,{id:v.id,category:v.category,package:v.package,entry:v.entry,version,status:'implemented',liveVerified:v.liveVerified===true,scope:v.scope,requiredBindings:[...setup.requiredBindings],capabilityIds:[v.id+':'+setup.symbol]});
    }
    if (host && !['fixture','live'].includes(host.mode)) throw Error('Invalid trusted adapter probe mode.');
    this.runtime=createAdapterRuntime({health:async()=>{},timeoutMs,maxConcurrent:8});
    db.exec(`CREATE TABLE IF NOT EXISTS adapter_heads(project TEXT NOT NULL,tenant TEXT NOT NULL,environment TEXT NOT NULL,adapter TEXT NOT NULL,latest INTEGER NOT NULL,active INTEGER,revoked INTEGER NOT NULL DEFAULT 0,lease TEXT,leaseUntil INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(project,tenant,environment,adapter)) STRICT;
CREATE TABLE IF NOT EXISTS adapter_revisions(project TEXT NOT NULL,tenant TEXT NOT NULL,environment TEXT NOT NULL,adapter TEXT NOT NULL,revision INTEGER NOT NULL,digest TEXT NOT NULL,config TEXT NOT NULL,author TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(project,tenant,environment,adapter,revision)) STRICT;
CREATE TABLE IF NOT EXISTS adapter_events(sequence INTEGER PRIMARY KEY AUTOINCREMENT,project TEXT NOT NULL,tenant TEXT NOT NULL,environment TEXT NOT NULL,adapter TEXT NOT NULL,revision INTEGER NOT NULL,action TEXT NOT NULL,actor TEXT NOT NULL,at INTEGER NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS adapter_observations(sequence INTEGER PRIMARY KEY AUTOINCREMENT,project TEXT NOT NULL,tenant TEXT NOT NULL,environment TEXT NOT NULL,adapter TEXT NOT NULL,revision INTEGER NOT NULL,status TEXT NOT NULL,mode TEXT NOT NULL,at INTEGER NOT NULL,durationMs INTEGER NOT NULL,requestId TEXT NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS adapter_observation_scope ON adapter_observations(project,tenant,environment,adapter,sequence);
CREATE INDEX IF NOT EXISTS adapter_event_scope ON adapter_events(project,tenant,environment,adapter,sequence);
CREATE TRIGGER IF NOT EXISTS adapter_event_update BEFORE UPDATE ON adapter_events BEGIN SELECT RAISE(ABORT,'Immutable adapter audit'); END;
CREATE TRIGGER IF NOT EXISTS adapter_event_delete BEFORE DELETE ON adapter_events BEGIN SELECT RAISE(ABORT,'Immutable adapter audit'); END;
CREATE TRIGGER IF NOT EXISTS adapter_revision_update BEFORE UPDATE ON adapter_revisions BEGIN SELECT RAISE(ABORT,'Immutable adapter revision'); END;
CREATE TRIGGER IF NOT EXISTS adapter_revision_delete BEFORE DELETE ON adapter_revisions BEGIN SELECT RAISE(ABORT,'Immutable adapter revision'); END;`);
  }
  private authorize(actor: Actor, s: Scope, roles: string[]) {
    if (!key.test(s.project)||!key.test(s.tenant)||!['development','staging','production','test'].includes(s.environment)) throw new InputError('Invalid adapter scope.');
    if (!roles.includes(actor.role)||(actor.role!=='admin'&&(!actor.projects.includes(s.project)||(actor.environments&&!actor.environments.includes(s.environment))))) throw new InputError('Adapter access denied.',403);
    if (!this.db.prepare('SELECT 1 FROM tenants WHERE project_id=? AND id=?').get(s.project,s.tenant)) throw new InputError('Tenant not found.',404);
  }
  private definition(id: string) { const d=this.definitions.get(id); if(!d)throw new InputError('Adapter is not registered.',404); return d; }
  private keys(s: Scope,id:string): [string,string,string,string] { this.definition(id); return [s.project,s.tenant,s.environment,id]; }
  private head(s:Scope,id:string): Head { return (this.db.prepare('SELECT latest,active,revoked,lease,leaseUntil FROM adapter_heads WHERE project=? AND tenant=? AND environment=? AND adapter=?').get(...this.keys(s,id)) as unknown as Head|undefined)??{latest:0,active:null,revoked:0,lease:null,leaseUntil:0}; }
  private revision(s:Scope,id:string,n:number): Revision { const r=this.db.prepare('SELECT revision,digest,config,author,at FROM adapter_revisions WHERE project=? AND tenant=? AND environment=? AND adapter=? AND revision=?').get(...this.keys(s,id),n) as unknown as (Omit<Revision,'config'>&{config:string})|undefined; if(!r)throw new InputError('Adapter revision not found.',404); return {...r,config:JSON.parse(r.config) as Config}; }
  private event(s:Scope,id:string,n:number,action:string,actor:string) {this.db.prepare('INSERT INTO adapter_events(project,tenant,environment,adapter,revision,action,actor,at) VALUES(?,?,?,?,?,?,?,?)').run(...this.keys(s,id),n,action,actor,this.now());}
  private tx<T>(fn:()=>T):T {this.db.exec('BEGIN IMMEDIATE');try{const result=fn();this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  catalog(actor:Actor,s:Scope,query:unknown='',category:unknown='',verification:unknown='all',implementation:unknown='implemented') {
    this.authorize(actor,s,['admin','viewer','editor','operator']);
    if(typeof query!=='string'||query.length>80||typeof category!=='string'||category.length>80||typeof verification!=='string'||!['all','verified','unverified'].includes(verification)||typeof implementation!=='string'||!['all','implemented','planned'].includes(implementation))throw new InputError('Invalid catalog filter.');
    return [...(implementation==='planned'?[]:this.definitions.values()),...(implementation==='implemented'?[]:this.planned.values())].filter(d=>(!category||d.category===category)&&(verification==='all'||d.liveVerified===(verification==='verified'))&&[d.id,d.category,d.scope].some(v=>v.toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>a.id.localeCompare(b.id)).map(d=>structuredClone(d));
  }
  private validate(id:string,input:unknown): Config {
    const d=this.definition(id),v=exact(input,['version','runtime','bindings']);
    if(v.version!==d.version||v.runtime!=='node')throw new InputError('Unsupported adapter version or runtime.');
    const b=exact(v.bindings,d.requiredBindings);const bindings:Record<string,string>=Object.create(null);
    for(const k of [...d.requiredBindings].sort()){const value=b[k];if(typeof value!=='string'||!ref.test(value))throw new InputError('Only registered binding references are accepted.');bindings[k]=value;}
    return {version:d.version,runtime:'node',bindings};
  }
  draft(actor:Actor,s:Scope,id:string,input:unknown) {
    this.authorize(actor,s,['admin','editor']);const v=exact(input,['expected','config']),expected=integer(v.expected),config=this.validate(id,v.config);
    return this.tx(()=>{const h=this.head(s,id);if(expected!==h.latest)throw conflict();const revision=h.latest+1,digest=sha([s.project,s.tenant,s.environment,id,revision,config]);
      this.db.prepare('INSERT INTO adapter_revisions(project,tenant,environment,adapter,revision,digest,config,author,at) VALUES(?,?,?,?,?,?,?,?,?)').run(...this.keys(s,id),revision,digest,JSON.stringify(config),actor.id,this.now());
      this.db.prepare('INSERT INTO adapter_heads(project,tenant,environment,adapter,latest) VALUES(?,?,?,?,?) ON CONFLICT(project,tenant,environment,adapter) DO UPDATE SET latest=excluded.latest').run(...this.keys(s,id),revision);
      this.event(s,id,revision,'draft',actor.id);return this.revision(s,id,revision);});
  }
  approve(actor:Actor,s:Scope,id:string,input:unknown) {
    this.authorize(actor,s,['admin','operator']);const v=exact(input,['revision','digest']),n=integer(v.revision,1);
    return this.tx(()=>{const h=this.head(s,id),r=this.revision(s,id,n);if(h.latest!==n||h.active===n||r.digest!==v.digest||h.revoked>=n)throw conflict();if(r.author===actor.id)throw new InputError('Independent adapter reviewer required.',403);this.validate(id,r.config);
      this.db.prepare('UPDATE adapter_heads SET active=?,lease=NULL,leaseUntil=0 WHERE project=? AND tenant=? AND environment=? AND adapter=?').run(n,...this.keys(s,id));this.event(s,id,n,'approve',actor.id);return this.detail(actor,s,id);});
  }
  revoke(actor:Actor,s:Scope,id:string,input:unknown) {
    this.authorize(actor,s,['admin','operator']);const v=exact(input,['revision','active']),n=integer(v.revision,1),active=integer(v.active,1);
    return this.tx(()=>{const h=this.head(s,id);if(h.latest!==n||h.active!==active)throw conflict();this.db.prepare('UPDATE adapter_heads SET revoked=?,active=NULL,lease=NULL,leaseUntil=0 WHERE project=? AND tenant=? AND environment=? AND adapter=?').run(n,...this.keys(s,id));this.event(s,id,n,'revoke',actor.id);return this.detail(actor,s,id);});
  }
  /** Restore an independently approved prior configuration as a new draft; never bypass approval. */
  rollback(actor:Actor,s:Scope,id:string,input:unknown) {
    this.authorize(actor,s,['admin','editor']);const v=exact(input,['expected','target']),expected=integer(v.expected),target=integer(v.target,1);
    return this.tx(()=>{const h=this.head(s,id);if(h.latest!==expected||target>=h.latest)throw conflict();
      if(!this.db.prepare("SELECT 1 FROM adapter_events WHERE project=? AND tenant=? AND environment=? AND adapter=? AND revision=? AND action='approve'").get(...this.keys(s,id),target))throw new InputError('Rollback target was never approved.',409);
      const previous=this.revision(s,id,target),config=this.validate(id,previous.config),revision=h.latest+1,digest=sha([s.project,s.tenant,s.environment,id,revision,config]);
      this.db.prepare('INSERT INTO adapter_revisions(project,tenant,environment,adapter,revision,digest,config,author,at) VALUES(?,?,?,?,?,?,?,?,?)').run(...this.keys(s,id),revision,digest,JSON.stringify(config),actor.id,this.now());
      this.db.prepare('UPDATE adapter_heads SET latest=? WHERE project=? AND tenant=? AND environment=? AND adapter=?').run(revision,...this.keys(s,id));
      this.event(s,id,revision,'rollback-draft',actor.id);return this.revision(s,id,revision);});
  }
  /** Validate the exact current draft against a trusted scoped host without exposing binding values. */
  async preflight(actor:Actor,s:Scope,id:string,input:unknown){
    this.authorize(actor,s,['admin','editor','operator']);const v=exact(input,['revision','digest']),n=integer(v.revision,1);
    if(!this.host)throw new InputError('No trusted adapter host is configured.',503);
    const draft=this.revision(s,id,n);if(this.head(s,id).latest!==n||draft.digest!==v.digest)throw conflict();
    this.validate(id,draft.config);let ready=false;
    try{ready=await this.runtime.run(async signal=>{const result=await this.host!.resolve(s,id,Object.freeze({...draft.config.bindings}),signal);signal.throwIfAborted();return result===true;});}catch{ready=false;}
    if(this.head(s,id).latest!==n||this.revision(s,id,n).digest!==draft.digest)throw conflict();
    return {scope:s,adapter:id,revision:n,digest:draft.digest,mode:this.host.mode,status:ready?'bindings-resolved':'unavailable',liveConnectivityVerified:false};
  }
  replacementPreview(actor:Actor,s:Scope,id:string,target:unknown){
    this.authorize(actor,s,['admin','viewer','editor','operator']);
    if(typeof target!=='string'||id===target)throw new InputError('Select a different registered adapter.');
    const current=this.definition(id),replacement=this.definition(target);
    if(current.category!==replacement.category)throw new InputError('Replacement category mismatch.',409);
    const from=this.head(s,id),to=this.head(s,target);
    return {scope:s,current:{id,active:from.active,capabilities:current.capabilityIds},replacement:{id:target,active:to.active,capabilities:replacement.capabilityIds,requiredBindings:replacement.requiredBindings},dependencies:{sharedBindings:current.requiredBindings.filter(field=>replacement.requiredBindings.includes(field)),newBindings:replacement.requiredBindings.filter(field=>!current.requiredBindings.includes(field))},integrationImpact:'unverified',automaticReplacement:false};
  }
  /** Host consumers must resolve each new invocation through this fence; no provider instance is exposed. */
  activeConfiguration(s:Scope,id:string) {const h=this.head(s,id);if(h.active===null||h.active<=h.revoked)throw new InputError('Adapter is not active.',409);const r=this.revision(s,id,h.active);this.validate(id,r.config);return r;}
  detail(actor:Actor,s:Scope,id:string) {
    this.authorize(actor,s,['admin','viewer','editor','operator']);const h=this.head(s,id),d=this.definition(id);
    const compatible=h.active===null||this.revision(s,id,h.active).config.version===d.version;
    const observation=h.active===null?undefined:this.db.prepare('SELECT sequence,revision,status,mode,at,durationMs,requestId FROM adapter_observations WHERE project=? AND tenant=? AND environment=? AND adapter=? AND revision=? ORDER BY sequence DESC LIMIT 1').get(...this.keys(s,id),h.active) as unknown as Observation|undefined;
    const health=!compatible||!observation||this.now()<observation.at||this.now()-observation.at>=this.freshnessMs?'unknown':observation.status;
    const state=h.active===null?(h.revoked?'revoked':h.latest?'configured':'unconfigured'):health==='healthy'?'active':health==='unknown'?'configured':'degraded';
    return {definition:structuredClone(d),latest:h.latest,active:h.active,state,health,observation:observation??null,draft:h.latest?this.revision(s,id,h.latest):null};
  }
  async probe(actor:Actor,s:Scope,id:string,input:unknown) {
    s=Object.freeze({...s});this.authorize(actor,s,['admin','operator']);const v=exact(input,['revision']),n=integer(v.revision,1);if(!this.host)throw new InputError('No trusted adapter probe is configured.',503);
    const requestId=randomUUID(),started=this.now();const r=this.tx(()=>{const h=this.head(s,id),r=this.activeConfiguration(s,id);if(r.revision!==n||(h.lease&&h.leaseUntil>started))throw conflict();this.db.prepare('UPDATE adapter_heads SET lease=?,leaseUntil=? WHERE project=? AND tenant=? AND environment=? AND adapter=?').run(requestId,started+this.timeoutMs+1000,...this.keys(s,id));return r;});
    let status:Status='unavailable';try {status=await this.runtime.run(async signal=>{if(!await this.host!.resolve(s,id,Object.freeze({...r.config.bindings}),signal))return 'unauthorized';signal.throwIfAborted();if(this.head(s,id).lease!==requestId||this.activeConfiguration(s,id).revision!==n)return 'unavailable';const result=await this.host!.probe(s,id,Object.freeze({...r.config.bindings}),signal);return ['healthy','unavailable','unauthorized','timeout'].includes(result)?result:'unavailable';});}catch(e){status=(e as {code?:string})?.code==='timeout'?'timeout':'unavailable';}
    return this.tx(()=>{const h=this.head(s,id);if(h.lease!==requestId||h.active!==n)throw conflict();const at=this.now();this.db.prepare('INSERT INTO adapter_observations(project,tenant,environment,adapter,revision,status,mode,at,durationMs,requestId) VALUES(?,?,?,?,?,?,?,?,?,?)').run(...this.keys(s,id),n,status,this.host!.mode,at,Math.max(0,at-started),requestId);this.db.prepare('UPDATE adapter_heads SET lease=NULL,leaseUntil=0 WHERE project=? AND tenant=? AND environment=? AND adapter=?').run(...this.keys(s,id));this.db.prepare('DELETE FROM adapter_observations WHERE project=? AND tenant=? AND environment=? AND adapter=? AND sequence NOT IN (SELECT sequence FROM adapter_observations WHERE project=? AND tenant=? AND environment=? AND adapter=? ORDER BY sequence DESC LIMIT 200)').run(...this.keys(s,id),...this.keys(s,id));return this.detail(actor,s,id);});
  }
  history(actor:Actor,s:Scope,id:string,before:unknown=Number.MAX_SAFE_INTEGER) {
    this.authorize(actor,s,['admin','viewer','editor','operator']);const rows=this.db.prepare('SELECT sequence,revision,status,mode,at,durationMs,requestId FROM adapter_observations WHERE project=? AND tenant=? AND environment=? AND adapter=? AND sequence<? ORDER BY sequence DESC LIMIT 51').all(...this.keys(s,id),integer(before,1)) as unknown as Observation[];return {items:rows.slice(0,50),next:rows.length>50?rows[49].sequence:null};
  }
  audit(actor:Actor,s:Scope,id:string,before:unknown=Number.MAX_SAFE_INTEGER) {
    this.authorize(actor,s,['admin','viewer','editor','operator']);const rows=this.db.prepare('SELECT sequence,revision,action,actor,at FROM adapter_events WHERE project=? AND tenant=? AND environment=? AND adapter=? AND sequence<? ORDER BY sequence DESC LIMIT 51').all(...this.keys(s,id),integer(before,1)) as unknown as {sequence:number;revision:number;action:string;actor:string;at:number}[];return {scope:s,adapter:id,items:rows.slice(0,50),next:rows.length>50?rows[49].sequence:null};
  }
}
