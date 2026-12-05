import {createHash,randomUUID} from 'node:crypto';
import type {SharedRateLimit} from './shared-rate-limit.js';
import type {BrowserEntries,BrowserStateStore} from './browser-state.js';
import {browserKeyring,openState,sealState,stateDigest,type Keyring} from './browser-keyring.js';
import type {Migration} from './storage-migrations.js';

export interface PgQuery {
  query(sql:string,values?:unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number|null}>;
}
export interface PgPool extends PgQuery {connect():Promise<PgQuery & {release():void}>}
export async function pgTransaction<T>(pool:PgPool,fn:(connection:PgQuery)=>Promise<T>):Promise<T>{
  const c=await pool.connect();
  try{await c.query('BEGIN');try{const r=await fn(c);await c.query('COMMIT');return r;}catch(e){await c.query('ROLLBACK');throw e;}}
  finally{c.release();}
}
export const postgresMigrations:readonly Migration[]=[{version:1,sql:`
CREATE TABLE IF NOT EXISTS console_pg_projects(id text PRIMARY KEY,name text NOT NULL,revision bigint NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS console_pg_tenants(project_id text NOT NULL REFERENCES console_pg_projects(id),id text NOT NULL,name text NOT NULL,config jsonb NOT NULL,revision bigint NOT NULL DEFAULT 1,PRIMARY KEY(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_grants(id text PRIMARY KEY,metadata jsonb NOT NULL,digest text NOT NULL UNIQUE,expires bigint NOT NULL,revoked bigint,revision bigint NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS console_pg_releases(project_id text NOT NULL REFERENCES console_pg_projects(id),id text NOT NULL,name text NOT NULL,version text NOT NULL,owner text NOT NULL,profile text NOT NULL,digest text NOT NULL,plan text NOT NULL,created_by text NOT NULL,status text NOT NULL CHECK(status IN ('draft','published','archived')),revision bigint NOT NULL DEFAULT 1,PRIMARY KEY(project_id,id),UNIQUE(project_id,name,version));
CREATE TABLE IF NOT EXISTS console_pg_release_events(project_id text NOT NULL,release_id text NOT NULL,revision bigint NOT NULL,action text NOT NULL,actor text NOT NULL,at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(project_id,release_id,revision),FOREIGN KEY(project_id,release_id) REFERENCES console_pg_releases(project_id,id));
CREATE TABLE IF NOT EXISTS console_pg_browser_state(scope text NOT NULL,kind text NOT NULL CHECK(kind IN ('session','pending')),id text NOT NULL,expires bigint NOT NULL,payload text NOT NULL,PRIMARY KEY(scope,kind,id));
CREATE INDEX IF NOT EXISTS console_pg_browser_expiry ON console_pg_browser_state(scope,expires);
CREATE TABLE IF NOT EXISTS console_pg_rate_windows(scope text NOT NULL,subject text NOT NULL,window bigint NOT NULL,hits bigint NOT NULL,PRIMARY KEY(scope,subject,window));
`}];
export async function migratePostgres(pool:PgPool,migrations=postgresMigrations){
  await pgTransaction(pool,async c=>{
    await c.query("SELECT pg_advisory_xact_lock(1800512)");
    await c.query('CREATE TABLE IF NOT EXISTS console_pg_schema_versions(version integer PRIMARY KEY,digest text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
    const sorted=[...migrations].sort((a,b)=>a.version-b.version);
    if(sorted.some((m,i)=>m.version!==i+1))throw Error('Noncontiguous migrations.');
    const old=(await c.query('SELECT version,digest FROM console_pg_schema_versions ORDER BY version')).rows;
    if(old.length>sorted.length)throw Error('Downgrade requires backup restore.');
    const digest=(sql:string)=>createHash('sha256').update(sql).digest('hex');
    for(const [i,row] of old.entries())if(row.version!==sorted[i]?.version||row.digest!==digest(sorted[i]!.sql))throw Error('Migration history mismatch.');
    for(const m of sorted.slice(old.length)){await c.query(m.sql);await c.query('INSERT INTO console_pg_schema_versions(version,digest) VALUES($1,$2)',[m.version,digest(m.sql)]);}
  });
}
export type ProjectRecord={id:string;name:string};
export type TenantRecord={project:string;id:string;name:string;config:unknown};
export type GrantRecord={id:string;role:'viewer'|'editor'|'operator';projects:string[];environments:string[];digest:string;expires:number};
export type ReleaseDraft={project:string;name:string;version:string;owner:string;profile:string;digest:string;plan:unknown;actor:string};
export interface ConsoleRepository {
  getProject(id:string):Promise<Record<string,unknown>|undefined>;
  createProject(value:ProjectRecord):Promise<boolean>;
  renameProject(id:string,expected:number,name:string):Promise<boolean>;
  getTenant(project:string,id:string):Promise<Record<string,unknown>|undefined>;
  createTenant(value:TenantRecord):Promise<boolean>;
  updateTenant(value:TenantRecord,expected:number):Promise<boolean>;
  issueGrant(value:GrantRecord):Promise<boolean>;
  findGrant(digest:string,now:number):Promise<Record<string,unknown>|undefined>;
  revokeGrant(id:string,expected:number,now:number):Promise<boolean>;
  createRelease(value:ReleaseDraft):Promise<string>;
  getRelease(project:string,id:string):Promise<Record<string,unknown>|undefined>;
  transitionRelease(project:string,id:string,expected:number,actor:string,action:'publish'|'archive'):Promise<boolean>;
}
const key=/^[a-z0-9][a-z0-9-]{0,63}$/;
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const changed=(r:{rowCount:number|null})=>r.rowCount===1;
function checkKey(id:string){if(!key.test(id))throw Error('Invalid repository key.');}
function checkRevision(n:number){if(!Number.isSafeInteger(n)||n<1)throw Error('Invalid expected revision.');}
export function createPostgresConsoleRepository(pool:PgPool):ConsoleRepository{
  const first=async(sql:string,values:unknown[])=>(await pool.query(sql,values)).rows[0];
  return {
    getProject:id=>first('SELECT id,name,revision FROM console_pg_projects WHERE id=$1',[id]),
    async createProject(v){checkKey(v.id);return changed(await pool.query('INSERT INTO console_pg_projects(id,name) VALUES($1,$2) ON CONFLICT DO NOTHING',[v.id,v.name]));},
    async renameProject(id,expected,name){checkRevision(expected);return changed(await pool.query('UPDATE console_pg_projects SET name=$3,revision=revision+1 WHERE id=$1 AND revision=$2',[id,expected,name]));},
    getTenant:(p,id)=>first('SELECT id,project_id,name,config,revision FROM console_pg_tenants WHERE project_id=$1 AND id=$2',[p,id]),
    async createTenant(v){checkKey(v.project);checkKey(v.id);return changed(await pool.query('INSERT INTO console_pg_tenants(project_id,id,name,config) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING',[v.project,v.id,v.name,JSON.stringify(v.config)]));},
    async updateTenant(v,expected){checkRevision(expected);return changed(await pool.query('UPDATE console_pg_tenants SET name=$4,config=$5::jsonb,revision=revision+1 WHERE project_id=$1 AND id=$2 AND revision=$3',[v.project,v.id,expected,v.name,JSON.stringify(v.config)]));},
    async issueGrant(v){
      if(!/^[a-f0-9]{64}$/.test(v.digest)||!['viewer','editor','operator'].includes(v.role)||!v.projects.length||v.projects.length>100||!v.environments.length||!Number.isSafeInteger(v.expires))throw Error('Invalid grant.');
      return pgTransaction(pool,async c=>{
        for(const p of v.projects){checkKey(p);if(!(await c.query('SELECT id FROM console_pg_projects WHERE id=$1 FOR KEY SHARE',[p])).rows.length)throw Error('Unknown project.');}
        const {digest,expires,...metadata}=v;
        return changed(await c.query('INSERT INTO console_pg_grants(id,metadata,digest,expires) VALUES($1,$2::jsonb,$3,$4) ON CONFLICT DO NOTHING',[v.id,JSON.stringify(metadata),digest,expires]));
      });
    },
    findGrant:(digest,now)=>first('SELECT id,metadata,expires,revision FROM console_pg_grants WHERE digest=$1 AND revoked IS NULL AND expires>$2',[digest,now]),
    async revokeGrant(id,expected,now){checkRevision(expected);return changed(await pool.query('UPDATE console_pg_grants SET revoked=$3,revision=revision+1 WHERE id=$1 AND revision=$2 AND revoked IS NULL',[id,expected,now]));},
    async createRelease(v){
      checkKey(v.project);checkKey(v.name);checkKey(v.owner);
      const plan=JSON.stringify(v.plan);if(!plan||hash(plan)!==v.digest)throw Error('Release source integrity mismatch.');
      return pgTransaction(pool,async c=>{
        const id=randomUUID();
        await c.query("INSERT INTO console_pg_releases(project_id,id,name,version,owner,profile,digest,plan,created_by,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft')",[v.project,id,v.name,v.version,v.owner,v.profile,v.digest,plan,v.actor]);
        await c.query("INSERT INTO console_pg_release_events(project_id,release_id,revision,action,actor) VALUES($1,$2,1,'create',$3)",[v.project,id,v.actor]);return id;
      });
    },
    async getRelease(p,id){
      const row=await first('SELECT * FROM console_pg_releases WHERE project_id=$1 AND id=$2',[p,id]);
      if(row&&hash(String(row.plan))!==row.digest)throw Error('Release source integrity mismatch.');
      return row;
    },
    async transitionRelease(p,id,expected,actor,action){
      checkRevision(expected);if(action!=='publish'&&action!=='archive')throw Error('Invalid release action.');
      return pgTransaction(pool,async c=>{
        const row=(await c.query('SELECT revision,status,created_by,digest,plan FROM console_pg_releases WHERE project_id=$1 AND id=$2 FOR UPDATE',[p,id])).rows[0];
        if(!row||Number(row.revision)!==expected||row.status==='archived')return false;
        if(action==='publish'&&(row.status!=='draft'||row.created_by===actor||hash(String(row.plan))!==row.digest))return false;
        const ok=changed(await c.query('UPDATE console_pg_releases SET status=$4,revision=revision+1 WHERE project_id=$1 AND id=$2 AND revision=$3',[p,id,expected,action==='publish'?'published':'archived']));
        if(ok)await c.query('INSERT INTO console_pg_release_events(project_id,release_id,revision,action,actor) VALUES($1,$2,$3,$4,$5)',[p,id,expected+1,action,actor]);return ok;
      });
    },
  };
}
export function postgresRateLimit(pool:PgQuery,scope:string,now=Date.now):SharedRateLimit{
  return {async check(key,maximum,windowMs){
    if(!Number.isSafeInteger(maximum)||maximum<1||!Number.isSafeInteger(windowMs)||windowMs<1000||key.length>128)throw Error('Invalid rate policy.');
    const window=Math.floor(now()/windowMs);
    const r=await pool.query('INSERT INTO console_pg_rate_windows(scope,subject,window,hits) VALUES($1,$2,$3,1) ON CONFLICT(scope,subject,window) DO UPDATE SET hits=least(console_pg_rate_windows.hits+1,$4) RETURNING hits',[scope,key,window,maximum+1]);
    if(!r.rows[0])throw Error('Rate store unavailable.');
    return {allowed:Number(r.rows[0].hits)<=maximum,resetAt:(window+1)*windowMs};
  }};
}
type Kind=keyof BrowserEntries;
export interface DurableBrowserState {
  get<K extends Kind>(kind:K,id:string,now:number):Promise<BrowserEntries[K]|undefined>;
  take<K extends Kind>(kind:K,id:string,now:number):Promise<BrowserEntries[K]|undefined>;
  put<K extends Kind>(kind:K,id:string,entry:BrowserEntries[K],now:number):Promise<boolean>;
  remove(kind:Kind,id:string):Promise<void>;
  rotate(id:string,nextId:string,now:number):Promise<boolean>;
}
export function asyncBrowserState(store:BrowserStateStore):DurableBrowserState{
  return {async get(k,id,n){return store.get(k,id,n)},async take(k,id,n){return store.take(k,id,n)},async put(k,id,e,n){return store.put(k,id,e,n)},async remove(k,id){store.remove(k,id)},async rotate(id,next,n){return store.rotateSession(id,next,n)}};
}
export function postgresBrowserState(pool:PgPool,key:Keyring|Uint8Array,scope:string):DurableBrowserState{
  const ring=browserKeyring(key);if(!scope)throw Error('Missing state scope.');
  const read=async(c:PgQuery,k:Kind,id:string,lock=false)=>(await c.query('SELECT expires,payload FROM console_pg_browser_state WHERE scope=$1 AND kind=$2 AND id=$3'+(lock?' FOR UPDATE':''),[scope,k,stateDigest(id)])).rows[0];
  function decode<K extends Kind>(k:K,id:string,row:Record<string,unknown>|undefined,now:number){if(!row||Number(row.expires)<=now)return;return openState<BrowserEntries[K]>(ring,scope,k,id,Number(row.expires),String(row.payload));}
  const remove=async(c:PgQuery,k:Kind,id:string)=>{await c.query('DELETE FROM console_pg_browser_state WHERE scope=$1 AND kind=$2 AND id=$3',[scope,k,stateDigest(id)]);};
  const insert=async(c:PgQuery,k:Kind,id:string,e:BrowserEntries[Kind])=>changed(await c.query('INSERT INTO console_pg_browser_state(scope,kind,id,expires,payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[scope,k,stateDigest(id),e.expires,sealState(ring,scope,k,id,e.expires,e)]));
  const lockScope=(c:PgQuery)=>c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['browser:'+scope]);
  return {
    async get(k,id,now){return decode(k,id,await read(pool,k,id),now);},
    async take(k,id,now){return pgTransaction(pool,async c=>{await lockScope(c);const row=await read(c,k,id,true);await remove(c,k,id);return decode(k,id,row,now);});},
    async remove(k,id){await pgTransaction(pool,async c=>{await lockScope(c);await remove(c,k,id);});},
    async put(k,id,e,now){if(e.expires<=now)return false;return pgTransaction(pool,async c=>{
      await lockScope(c);await c.query('DELETE FROM console_pg_browser_state WHERE scope=$1 AND expires<=$2',[scope,now]);
      const count=(await c.query('SELECT count(*) AS total FROM console_pg_browser_state WHERE scope=$1 AND kind=$2',[scope,k])).rows[0];
      if(Number(count?.total)>=200)return false;return insert(c,k,id,e);
    });},
    async rotate(id,next,now){if(id===next)return false;return pgTransaction(pool,async c=>{
      await lockScope(c);const row=await read(c,'session',id,true),entry=decode('session',id,row,now);
      if(!entry||!(await insert(c,'session',next,entry)))return false;await remove(c,'session',id);return true;
    });},
  };
}
