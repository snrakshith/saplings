import { randomUUID, randomBytes } from 'node:crypto';
import { pgTransaction, type PgPool, type PgQuery } from './postgres-repository.js';
import type { WebsitePreview, WebsiteHistory, WebsiteScope, WebsiteRelease, WebsitePlan, WebsiteInventory, WebsiteDomain, WebsiteTarget } from '../../../shared/website-delivery.js';
import { websiteBuildStages,websiteBuildDiagnosticCodes,type WebsiteBuildStage,type WebsiteBuildDiagnosticCode } from '../../../shared/website-delivery.js';
import {websiteInventoryQuery} from '../../flow/website-inventory.js';
import {inventoryPage} from '../../delivery/runtime-inventory.js';
import {domainDispatchInventory} from '../../flow/domain-dispatch-inventory.js';
import { InputError } from '../../input.js';
import { artifactManifest, sha256, websitePlan, validDomain, domainChallenge } from '../../flow/website-plan.js';

const where = 'project_id=$1 AND tenant_id=$2 AND environment=$3';
const keys = (scope: WebsiteScope) => [scope.projectId, scope.tenantId, scope.environment];
const table = 'console_pg_website_releases';
const clock = 'floor(extract(epoch FROM clock_timestamp())*1000)::bigint';
const decode = (row: Record<string, unknown>): WebsiteRelease => ({
  id:String(row.id), plan:row.plan as WebsitePlan, status:row.status as WebsiteRelease['status'],
  requestedBy:String(row.requested_by), approvedBy:row.approved_by === null ? null : String(row.approved_by),
  createdAt:Number(row.created_at), attempts:Number(row.attempts), manifest:row.manifest as WebsiteRelease['manifest'],
  artifactPrefix:row.artifact_prefix === null ? null : String(row.artifact_prefix),
});
const domainView = (row: Record<string, unknown>): WebsiteDomain => ({
  domain:String(row.domain), status:row.status as WebsiteDomain['status'],
  challenge:domainChallenge(String(row.domain),String(row.token)),
});
async function release(c: PgQuery, scope: WebsiteScope, id: string, lock = false) {
  const row=(await c.query('SELECT * FROM '+table+' WHERE '+where+' AND id=$4'+(lock?' FOR UPDATE':''),[...keys(scope),id])).rows[0];
  if(!row)throw new InputError('Release not found.',404);
  return row;
}
async function target(c:PgQuery,scope:WebsiteScope):Promise<WebsiteTarget>{
  const row=(await c.query('SELECT revision,release_id FROM console_pg_website_targets WHERE '+where,keys(scope))).rows[0];
  return row?{revision:Number(row.revision),releaseId:String(row.release_id)}:{revision:0,releaseId:null};
}
async function lockScope(c:PgQuery,scope:WebsiteScope) {
  const row=(await c.query('SELECT id FROM console_pg_tenants WHERE project_id=$1 AND id=$2 FOR UPDATE',keys(scope).slice(0,2))).rows[0];
  if(!row)throw new InputError('Tenant not found.',404);
}

function previewKey(scope:WebsiteScope,value:unknown):string {
 if(!['development','staging','test'].includes(scope.environment)||typeof value!=='string'||!/^pr-[1-9][0-9]{0,9}$/.test(value))throw new InputError('Valid non-production preview required.');
 return value;
}
async function previewState(c:PgQuery,scope:WebsiteScope,value:unknown):Promise<WebsitePreview>{
 const preview=previewKey(scope,value),r=(await c.query('SELECT revision,release_id,retired FROM console_pg_website_previews WHERE '+where+' AND preview=$4',[...keys(scope),preview])).rows[0];
 const lifecycle=(await c.query('SELECT state,requires_selection FROM console_pg_website_preview_lifecycle WHERE '+where+' AND preview=$4',[...keys(scope),preview])).rows[0];
 return {preview,revision:r?Number(r.revision):0,releaseId:r?.release_id&&lifecycle?.requires_selection!==true?String(r.release_id):null,retired:r?.retired===true,suspended:lifecycle?.state==='closed',requiresSelection:lifecycle?.requires_selection===true};
}
/** Opt-in PostgreSQL repository; the Podium HTTP host still refuses mixed persistence.
 * Authorization must be performed by the caller using the canonical Podium policies. */
export class PostgresWebsiteRepository {
  constructor(private readonly pool:PgPool){}
  async inventory(scope:WebsiteScope,query:unknown={}):Promise<WebsiteInventory>{
    const q=websiteInventoryQuery(query),args:(string|number)[]=[...keys(scope)];
    let sql='SELECT * FROM '+table+' WHERE '+where;
    const bind=(v:string|number)=>{args.push(v);return String.fromCharCode(36)+args.length;};
    if(q.status)sql+=' AND status='+bind(q.status);
    if(q.before){const at=bind(q.before.at),id=bind(q.before.id);sql+=' AND (created_at < '+at+' OR (created_at = '+at+' AND id < '+id+'))';}
    const page=inventoryPage((await this.pool.query(sql+' ORDER BY created_at DESC,id DESC LIMIT 101',args)).rows.map(decode));
    const domains=(await this.pool.query('SELECT domain,token,status FROM console_pg_website_domains WHERE '+where+' ORDER BY domain LIMIT 100',keys(scope))).rows.map(domainView);
    const dispatch=(await this.pool.query('SELECT domain,action,state,count(*) AS count FROM console_pg_website_aws_dispatch WHERE '+where+' GROUP BY domain,action,state ORDER BY domain,action,state',keys(scope))).rows;
    return {releases:page.operations,nextCursor:page.nextCursor,domains:domainDispatchInventory(domains,dispatch),target:await target(this.pool,scope)};
  }
  async selectedRelease(scope:WebsiteScope):Promise<WebsiteRelease|null>{
    const row=(await this.pool.query('SELECT r.* FROM console_pg_website_targets t JOIN console_pg_website_releases r ON r.project_id=t.project_id AND r.tenant_id=t.tenant_id AND r.environment=t.environment AND r.id=t.release_id WHERE t.project_id=$1 AND t.tenant_id=$2 AND t.environment=$3',keys(scope))).rows[0];
    return row?decode(row):null;
  }
  async preview(scope:WebsiteScope,value:unknown){return previewState(this.pool,scope,value);}
  async selectPreview(scope:WebsiteScope,id:string,expected:number,actor:string){
    return pgTransaction(this.pool,async c=>{
      await lockScope(c,scope);
      const r=decode(await release(c,scope,id,true)),preview=previewKey(scope,r.plan.preview),old=await previewState(c,scope,preview);
      if(!Number.isSafeInteger(expected)||old.revision!==expected||old.retired||old.suspended||r.status!=='ready'||!r.manifest||!r.artifactPrefix||r.requestedBy===actor)throw new InputError('Ready preview, current revision and independent operator required.',409);
      await c.query('INSERT INTO console_pg_website_previews(project_id,tenant_id,environment,preview,revision,release_id,retired) VALUES($1,$2,$3,$4,$5,$6,false) ON CONFLICT(project_id,tenant_id,environment,preview) DO UPDATE SET revision=excluded.revision,release_id=excluded.release_id',[...keys(scope),preview,expected+1,id]);
      await c.query('UPDATE console_pg_website_preview_lifecycle SET requires_selection=false WHERE '+where+' AND preview=$4',[...keys(scope),preview]);
      return previewState(c,scope,preview);
    });
  }
  async observePreview(scope:WebsiteScope,value:unknown,repository:string,state:'open'|'closed',at:number):Promise<WebsitePreview>{
    const preview=previewKey(scope,value);
    if(!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/.test(repository)||!['open','closed'].includes(state)||!Number.isSafeInteger(at)||at<1)throw new InputError('Invalid preview observation.');
    return pgTransaction(this.pool,async c=>{
      await lockScope(c,scope);
      if((await c.query("SELECT 1 FROM "+table+" WHERE "+where+" AND plan->>'preview'=$4 AND plan->>'repository'<>$5 LIMIT 1",[...keys(scope),preview,repository])).rows.length)throw new InputError('Preview repository mismatch.',409);
      const prior=(await c.query('SELECT repository,state,observed_at FROM console_pg_website_preview_lifecycle WHERE '+where+' AND preview=$4',[...keys(scope),preview])).rows[0];
      if(prior&&prior.repository!==repository)throw new InputError('Preview repository mismatch.',409);
      const old=await previewState(c,scope,preview);
      if(old.retired||prior&&Number(prior.observed_at)>at)return old;
      if(prior&&Number(prior.observed_at)===at&&(prior.state===state||prior.state==='closed'))return old;
      const changed=!prior||prior.state!==state;
      await c.query('INSERT INTO console_pg_website_preview_lifecycle(project_id,tenant_id,environment,preview,repository,observed_at,state,requires_selection) VALUES($1,$2,$3,$4,$5,$6,$7,true) ON CONFLICT(project_id,tenant_id,environment,preview) DO UPDATE SET observed_at=excluded.observed_at,state=excluded.state,requires_selection=CASE WHEN console_pg_website_preview_lifecycle.state<>excluded.state THEN true ELSE console_pg_website_preview_lifecycle.requires_selection END',[...keys(scope),preview,repository,at,state]);
      if(changed){
        await c.query('UPDATE console_pg_website_previews SET revision=revision+1 WHERE '+where+' AND preview=$4',[...keys(scope),preview]);
        if(state==='closed')await c.query("UPDATE "+table+" SET status='dead',lease_token=NULL,lease_until=NULL WHERE "+where+" AND plan->>'preview'=$4 AND status IN ('awaiting-approval','queued','running')",[...keys(scope),preview]);
      }
      return previewState(c,scope,preview);
    });
  }
  async retirePreview(scope:WebsiteScope,value:unknown,repository?:string){
    const preview=previewKey(scope,value);
    return pgTransaction(this.pool,async c=>{
      await lockScope(c,scope);
      if(repository!==undefined&&(await c.query("SELECT 1 FROM "+table+" WHERE "+where+" AND plan->>'preview'=$4 AND plan->>'repository'<>$5 LIMIT 1",[...keys(scope),preview,repository])).rows.length)throw new InputError('Preview repository mismatch.',409);
      const old=await previewState(c,scope,preview);if(old.retired)return old;
      await c.query('INSERT INTO console_pg_website_previews(project_id,tenant_id,environment,preview,revision,release_id,retired) VALUES($1,$2,$3,$4,$5,NULL,true) ON CONFLICT(project_id,tenant_id,environment,preview) DO UPDATE SET revision=excluded.revision,release_id=NULL,retired=true',[...keys(scope),preview,old.revision+1]);
      await c.query("UPDATE "+table+" SET status='dead',lease_token=NULL,lease_until=NULL WHERE "+where+" AND plan->>'preview'=$4 AND status IN ('awaiting-approval','queued','running')",[...keys(scope),preview]);
      return previewState(c,scope,preview);
    });
  }
  async selectedPreview(scope:WebsiteScope,value:string):Promise<WebsiteRelease|null>{
    const preview=previewKey(scope,value),r=(await this.pool.query('SELECT r.* FROM console_pg_website_previews t JOIN console_pg_website_releases r ON r.project_id=t.project_id AND r.tenant_id=t.tenant_id AND r.environment=t.environment AND r.id=t.release_id WHERE t.project_id=$1 AND t.tenant_id=$2 AND t.environment=$3 AND t.preview=$4 AND t.retired=false AND NOT EXISTS(SELECT 1 FROM console_pg_website_preview_lifecycle l WHERE l.project_id=t.project_id AND l.tenant_id=t.tenant_id AND l.environment=t.environment AND l.preview=t.preview AND (l.state=\'closed\' OR l.requires_selection))',[...keys(scope),preview])).rows[0];
    return r?decode(r):null;
  }
  async getRelease(scope:WebsiteScope,id:string):Promise<WebsiteRelease>{return decode(await release(this.pool,scope,id));}
  async history(scope:WebsiteScope,id:string):Promise<WebsiteHistory>{
    await release(this.pool,scope,id);
    const events=(await this.pool.query('SELECT sequence,status,attempt,at FROM console_pg_website_events WHERE '+where+' AND release_id=$4 ORDER BY sequence DESC LIMIT 100',[...keys(scope),id])).rows.reverse().map(r=>({sequence:Number(r.sequence),status:r.status as WebsiteRelease['status'],attempt:Number(r.attempt),at:Number(r.at)}));
    const promotions=(await this.pool.query('SELECT revision,at FROM console_pg_website_promotions WHERE '+where+' AND release_id=$4 ORDER BY revision DESC LIMIT 100',[...keys(scope),id])).rows.reverse().map(r=>({revision:Number(r.revision),at:Number(r.at)}));
    const buildLogs=(await this.pool.query('SELECT sequence,attempt,stage,at FROM console_pg_website_build_logs WHERE '+where+' AND release_id=$4 ORDER BY sequence',[...keys(scope),id])).rows.map(r=>({sequence:Number(r.sequence),attempt:Number(r.attempt),stage:r.stage as WebsiteBuildStage,at:Number(r.at)}));
    const diagnostics=(await this.pool.query('SELECT sequence,attempt,code,at FROM console_pg_website_build_diagnostics WHERE '+where+' AND release_id=$4 ORDER BY sequence',[...keys(scope),id])).rows.map(r=>({sequence:Number(r.sequence),attempt:Number(r.attempt),code:r.code as WebsiteBuildDiagnosticCode,at:Number(r.at)}));
    return {releaseId:id,events,promotions,buildLogs,diagnostics};
  }
  async request(scope:WebsiteScope,actor:string,idem:unknown,raw:unknown):Promise<WebsiteRelease>{
    if(typeof idem!=='string'||!/^[a-zA-Z0-9_-]{16,100}$/.test(idem))throw new InputError('Valid idempotency key required.');
    const plan=websitePlan(raw), hash=sha256(JSON.stringify(plan));
    if(scope.environment==='production'&&plan.preview!==null)throw new InputError('Preview requires a non-production environment.');
    return pgTransaction(this.pool,async c=>{
      await lockScope(c,scope);
      const existing=(await c.query('SELECT * FROM '+table+' WHERE '+where+' AND requested_by=$4 AND idem=$5',[...keys(scope),actor,idem])).rows[0];
      if(existing){if(existing.request_hash!==hash)throw new InputError('Idempotency conflict.',409);return decode(existing);}
      if(plan.preview!==null){const state=await previewState(c,scope,plan.preview),binding=(await c.query('SELECT repository FROM console_pg_website_preview_lifecycle WHERE '+where+' AND preview=$4',[...keys(scope),plan.preview])).rows[0];if(state.retired||state.suspended||binding&&binding.repository!==plan.repository)throw new InputError('Preview is unavailable or repository is mismatched.',409);}
      const active=Number((await c.query("SELECT count(*) AS n FROM "+table+" WHERE "+where+" AND status IN ('awaiting-approval','queued','running')",keys(scope))).rows[0]?.n);
      if(active>=50)throw new InputError('Active website release quota exceeded.',409);
      const id=randomUUID();
      const inserted=(await c.query('INSERT INTO '+table+'(project_id,tenant_id,environment,id,idem,request_hash,plan,status,requested_by,created_at) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,\'awaiting-approval\',$8,'+clock+') ON CONFLICT(project_id,tenant_id,environment,requested_by,idem) DO NOTHING RETURNING *',[...keys(scope),id,idem,hash,JSON.stringify(plan),actor])).rows[0];
      if(inserted)return decode(inserted);
      const old=(await c.query('SELECT * FROM '+table+' WHERE '+where+' AND requested_by=$4 AND idem=$5',[...keys(scope),actor,idem])).rows[0];
      if(!old||old.request_hash!==hash)throw new InputError('Idempotency conflict.',409);
      return decode(old);
    });
  }
  async approve(scope:WebsiteScope,id:string,actor:string):Promise<WebsiteRelease>{
    const row=(await this.pool.query("UPDATE "+table+" SET status='queued',approved_by=$5 WHERE "+where+" AND id=$4 AND status='awaiting-approval' AND requested_by<>$5 RETURNING *",[...keys(scope),id,actor])).rows[0];
    if(!row)throw new InputError('Independent approval of a pending release required.',409);
    return decode(row);
  }
  async claim(scope:WebsiteScope){
    return pgTransaction(this.pool,async c=>{
      await c.query("UPDATE "+table+" SET status='dead',lease_token=NULL,lease_until=NULL WHERE "+where+" AND status='running' AND attempts>=3 AND lease_until<="+clock,keys(scope));
      const row=(await c.query("SELECT id FROM "+table+" WHERE "+where+" AND attempts<3 AND (status='queued' OR (status='running' AND lease_until<="+clock+")) ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED",keys(scope))).rows[0];
      if(!row)return null;
      const token=randomUUID();
      const updated=(await c.query("UPDATE "+table+" SET status='running',attempts=attempts+1,lease_token=$5,lease_until="+clock+"+60000 WHERE "+where+" AND id=$4 RETURNING *",[...keys(scope),row.id,token])).rows[0];
      if(!updated)throw Error('Claim failed.');
      return {release:decode(updated),token};
    });
  }
  async recordBuildDiagnostic(scope:WebsiteScope,id:string,token:string,code:WebsiteBuildDiagnosticCode){
    if(!websiteBuildDiagnosticCodes.includes(code))throw new InputError('Invalid build diagnostic.');
    await pgTransaction(this.pool,async c=>{
      const r=await release(c,scope,id,true),now=Number((await c.query('SELECT '+clock+' AS now')).rows[0]?.now);
      if(r.status!=='running'||r.lease_token!==token||Number(r.lease_until)<=now)throw new InputError('Worker lease expired or fenced.',409);
      await c.query('INSERT INTO console_pg_website_build_diagnostics(project_id,tenant_id,environment,release_id,attempt,code,at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(project_id,tenant_id,environment,release_id,attempt,code) DO NOTHING',[...keys(scope),id,Number(r.attempts),code,now]);
    });
  }
  async recordBuildStage(scope:WebsiteScope,id:string,token:string,stage:WebsiteBuildStage){
    if(!websiteBuildStages.includes(stage))throw new InputError('Invalid build stage.');
    await pgTransaction(this.pool,async c=>{
      const r=await release(c,scope,id,true),now=Number((await c.query('SELECT '+clock+' AS now')).rows[0]?.now);
      if(r.status!=='running'||r.lease_token!==token||Number(r.lease_until)<=now)throw new InputError('Worker lease expired or fenced.',409);
      await c.query('INSERT INTO console_pg_website_build_logs(project_id,tenant_id,environment,release_id,attempt,stage,at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(project_id,tenant_id,environment,release_id,attempt,stage) DO NOTHING',[...keys(scope),id,Number(r.attempts),stage,now]);
    });
  }
  async heartbeat(scope:WebsiteScope,id:string,token:string){
    return (await this.pool.query("UPDATE "+table+" SET lease_until="+clock+"+60000 WHERE "+where+" AND id=$4 AND status='running' AND lease_token=$5 AND lease_until>"+clock,[...keys(scope),id,token])).rowCount===1;
  }
  async finish(scope:WebsiteScope,id:string,token:string,files:unknown,artifactPrefix?:string){
    const manifest=artifactManifest(files);
    if(artifactPrefix!==undefined&&artifactPrefix!=='flow/'+id+'/'+token+'/'+manifest.digest+'/')throw new InputError('Invalid artifact prefix.');
    const row=(await this.pool.query("UPDATE "+table+" SET status='ready',manifest=$6::jsonb,artifact_prefix=$7,lease_token=NULL,lease_until=NULL WHERE "+where+" AND id=$4 AND status='running' AND lease_token=$5 AND lease_until>"+clock+" RETURNING *",[...keys(scope),id,token,JSON.stringify(manifest),artifactPrefix??null])).rows[0];
    if(!row)throw new InputError('Worker lease expired or fenced.',409);
    return decode(row);
  }
  async fail(scope:WebsiteScope,id:string,token:string){
    const result=await this.pool.query("UPDATE "+table+" SET status=CASE WHEN attempts>=3 THEN 'dead' ELSE 'queued' END,lease_token=NULL,lease_until=NULL WHERE "+where+" AND id=$4 AND status='running' AND lease_token=$5 AND lease_until>"+clock,[...keys(scope),id,token]);
    if(result.rowCount!==1)throw new InputError('Worker lease expired or fenced.',409);
  }
  async selectRelease(scope:WebsiteScope,id:string,expected:number,actor:string){
    return pgTransaction(this.pool,async c=>{
      await lockScope(c,scope);
      const row=await release(c,scope,id,true), current=await target(c,scope);
      if(!Number.isSafeInteger(expected)||current.revision!==expected||row.status!=='ready'||!row.manifest||decode(row).plan.preview!==null||row.requested_by===actor)
        throw new InputError('Ready non-preview release, independent operator and current revision required.',409);
      const next=expected+1;
      await c.query('INSERT INTO console_pg_website_targets(project_id,tenant_id,environment,revision,release_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(project_id,tenant_id,environment) DO UPDATE SET revision=excluded.revision,release_id=excluded.release_id',[...keys(scope),next,id]);
      await c.query('INSERT INTO console_pg_website_promotions(project_id,tenant_id,environment,revision,release_id,actor,at) VALUES($1,$2,$3,$4,$5,$6,'+clock+')',[...keys(scope),next,id,actor]);
      return {revision:next,releaseId:id};
    });
  }
  async requestDomain(scope:WebsiteScope,value:unknown){
    if(typeof value!=='string'||!validDomain(value))throw new InputError('Provide a lowercase fully qualified domain.');
    return pgTransaction(this.pool,async c=>{
      await lockScope(c,scope);
      const old=(await c.query('SELECT domain,token,status FROM console_pg_website_domains WHERE '+where+' AND domain=$4',[...keys(scope),value])).rows[0];
      if(old)return domainView(old);
      const count=(await c.query('SELECT count(*) AS n FROM console_pg_website_domains WHERE '+where,keys(scope))).rows[0]?.n;
      if(Number(count)>=100)throw new InputError('Domain quota exceeded.',409);
      const token=randomBytes(32).toString('hex');
      await c.query("INSERT INTO console_pg_website_domains(project_id,tenant_id,environment,domain,token,status) VALUES($1,$2,$3,$4,$5,'pending')",[...keys(scope),value,token]);
      return domainView({domain:value,token,status:'pending'});
    });
  }
  async verifyDomain(scope:WebsiteScope,value:unknown,verify:(domain:string,token:string)=>Promise<boolean>){
    if(typeof value!=='string'||!validDomain(value))throw new InputError('Invalid domain.');
    const row=(await this.pool.query('SELECT token FROM console_pg_website_domains WHERE '+where+' AND domain=$4',[...keys(scope),value])).rows[0];
    if(!row)throw new InputError('Domain not found.',404);
    const token=String(row.token);
    if(!await verify(value,token))throw new InputError('DNS TXT proof not found.',409);
    try{
      const updated=(await this.pool.query("UPDATE console_pg_website_domains SET status='verified' WHERE "+where+" AND domain=$4 AND token=$5 RETURNING domain,token,status",[...keys(scope),value,token])).rows[0];
      if(!updated)throw new InputError('Domain challenge changed.',409);
      return domainView(updated);
    }catch(error){
      if(error&&typeof error==='object'&&'code' in error&&error.code==='23505')throw new InputError('Domain already assigned.',409);
      throw error;
    }
  }
}
