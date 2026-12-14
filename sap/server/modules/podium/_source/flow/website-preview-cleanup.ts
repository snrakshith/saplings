import type {DatabaseSync} from 'node:sqlite';
import type {StorageAdapter} from '@saplings/sdk';
import type {WebsiteScope} from '../../shared/website-delivery.js';
import {artifactNamespace} from './artifact-storage.js';
import {artifactManifest,sha256} from './website-plan.js';
type Result='retained'|'pending'|'complete';
const where='project_id=? AND tenant_id=? AND environment=?';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
/** Opt-in trusted SQLite maintenance host. Only terminally retired previews qualify, not
 * reversible close/reopen. Retention begins at first persisted observation, conservatively.
 * Exact immutable manifest keys only; no prefix delete, no request-facing route.
 * SDK delete is logical deletion; physical version expiry requires provider policy. */
export function createRetiredPreviewCollector(config:{
 db:DatabaseSync;storage:Pick<StorageAdapter,'get'|'delete'>;retentionMs:number;
 authorize(scope:WebsiteScope,releaseId:string,signal:AbortSignal):Promise<boolean>;
 now?:()=>number;
}){
 const {db,storage}=config,now=config.now??Date.now;
 if(!Number.isSafeInteger(config.retentionMs)||config.retentionMs<86400000)throw Error('Preview retention must be at least one day.');
 db.exec(`CREATE TABLE IF NOT EXISTS podium_website_preview_cleanup (
 project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL, release_id TEXT NOT NULL,
 prefix TEXT NOT NULL, observed_at INTEGER NOT NULL, next_file INTEGER NOT NULL CHECK(next_file>=0),
 PRIMARY KEY(project_id,tenant_id,environment,release_id),
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES podium_website_releases(project_id,tenant_id,environment,id)
 ) STRICT;`);
 return async(scope:WebsiteScope,releaseId:string,signal:AbortSignal):Promise<Result>=>{
  const ns=artifactNamespace(scope),args=[scope.projectId,scope.tenantId,scope.environment,releaseId] as const;
  if(scope.environment==='production'||!uuid.test(releaseId)||signal.aborted||!await config.authorize(scope,releaseId,signal)||signal.aborted)throw Error('Preview cleanup denied.');
  const read=()=>db.prepare(`SELECT r.artifact_prefix,r.manifest FROM podium_website_releases r
   JOIN podium_website_previews p ON p.project_id=r.project_id AND p.tenant_id=r.tenant_id AND p.environment=r.environment AND p.preview=json_extract(r.plan,'$.preview')
   WHERE r.project_id=? AND r.tenant_id=? AND r.environment=? AND r.id=? AND r.status='ready' AND p.retired=1 AND p.release_id IS NULL
   AND NOT EXISTS(SELECT 1 FROM podium_website_targets t WHERE t.project_id=r.project_id AND t.tenant_id=r.tenant_id AND t.environment=r.environment AND t.release_id=r.id)`).get(...args);
  const row=read();
  if(!row||typeof row.artifact_prefix!=='string'||typeof row.manifest!=='string')throw Error('Preview cleanup denied.');
  const raw=JSON.parse(row.manifest),manifest=artifactManifest(raw.files),prefix=row.artifact_prefix,parts=prefix.split('/');
  if(raw.digest!==manifest.digest||parts.length!==5||parts[0]!=='flow'||parts[1]!==releaseId||!uuid.test(parts[2]??'')||parts[3]!==manifest.digest||parts[4]!=='')throw Error('Invalid preview receipt.');
  const time=now();if(!Number.isSafeInteger(time)||time<0)throw Error('Invalid cleanup clock.');
  db.prepare('INSERT OR IGNORE INTO podium_website_preview_cleanup(project_id,tenant_id,environment,release_id,prefix,observed_at,next_file) VALUES(?,?,?,?,?,?,0)').run(...args,prefix,time);
  const journal=()=>db.prepare('SELECT prefix,observed_at,next_file FROM podium_website_preview_cleanup WHERE '+where+' AND release_id=?').get(...args);
  const state=journal();
  if(!state||state.prefix!==prefix)throw Error('Preview cleanup identity changed.');
  if(time-Number(state.observed_at)<config.retentionMs)return 'retained';
  let cursor=Number(state.next_file);
  if(!Number.isSafeInteger(cursor)||cursor<0||cursor>manifest.files.length)throw Error('Invalid cleanup progress.');
  const end=Math.min(cursor+50,manifest.files.length);
  for(;cursor<end;cursor++){
   if(signal.aborted||!await config.authorize(scope,releaseId,signal)||signal.aborted||read()?.artifact_prefix!==prefix||Number(journal()?.next_file)!==cursor)throw Error('Preview cleanup fence lost.');
   const file=manifest.files[cursor]!,key=prefix+file.path;
   if(file.bytes>10*1024*1024)throw Error('Preview cleanup file exceeds bound.');
   const object=await storage.get(ns,key);
   if(object&&(object.data.byteLength!==file.bytes||sha256(object.data)!==file.sha256))throw Error('Preview artifact changed.');
   if(signal.aborted||!await config.authorize(scope,releaseId,signal)||signal.aborted||read()?.artifact_prefix!==prefix||Number(journal()?.next_file)!==cursor)throw Error('Preview cleanup fence lost.');
   if(object)await storage.delete(ns,key);
   if(await storage.get(ns,key))throw Error('Preview deletion not observed.');
   const changed=db.prepare('UPDATE podium_website_preview_cleanup SET next_file=? WHERE '+where+' AND release_id=? AND prefix=? AND next_file=?').run(cursor+1,...args,prefix,cursor).changes;
   if(changed!==1)throw Error('Preview cleanup progress changed.');
  }
  return cursor===manifest.files.length?'complete':'pending';
 };
}
