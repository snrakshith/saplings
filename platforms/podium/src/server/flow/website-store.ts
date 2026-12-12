import { randomUUID, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { WebsitePreview, WebsiteHistory, WebsiteScope, WebsiteRelease, WebsiteInventory, WebsitePlan, WebsiteTarget, WebsiteDomain } from '../../shared/website-delivery.js';
import { websiteBuildStages,websiteBuildDiagnosticCodes,type WebsiteBuildStage,type WebsiteBuildDiagnosticCode } from '../../shared/website-delivery.js';
import {websiteInventoryQuery} from './website-inventory.js';
import {inventoryPage} from '../delivery/runtime-inventory.js';
import {domainDispatchInventory} from './domain-dispatch-inventory.js';
import {websiteAwsJournalSchema} from './aws-website-journal.js';
import {deliveryOutboxSchema} from '../delivery/outbox.js';
import { InputError } from '../input.js';
import { artifactManifest, sha256, websitePlan, domainChallenge, validDomain } from './website-plan.js';

export const websiteSchema = deliveryOutboxSchema+`
CREATE TABLE IF NOT EXISTS podium_website_releases (
 project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL CHECK(environment IN ('development','staging','production','test')),
 id TEXT NOT NULL, idem TEXT NOT NULL, request_hash TEXT NOT NULL, plan TEXT NOT NULL CHECK(json_valid(plan)),
 status TEXT NOT NULL CHECK(status IN ('awaiting-approval','queued','running','ready','dead')),
 requested_by TEXT NOT NULL, approved_by TEXT, created_at INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0, lease_token TEXT, lease_until INTEGER, manifest TEXT CHECK(manifest IS NULL OR json_valid(manifest)), artifact_prefix TEXT,
 PRIMARY KEY(project_id,tenant_id,environment,id),
 UNIQUE(project_id,tenant_id,environment,requested_by,idem),
 FOREIGN KEY(project_id,tenant_id) REFERENCES tenants(project_id,id)
) STRICT;
CREATE TABLE IF NOT EXISTS podium_website_domains (
 project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL CHECK(environment IN ('development','staging','production','test')),
 domain TEXT NOT NULL, token TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','verified')),
 PRIMARY KEY(project_id,tenant_id,environment,domain),
 FOREIGN KEY(project_id,tenant_id) REFERENCES tenants(project_id,id)
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS podium_website_domain_owner ON podium_website_domains(domain) WHERE status='verified';
CREATE INDEX IF NOT EXISTS podium_website_queue ON podium_website_releases(status,lease_until,created_at);
CREATE TABLE IF NOT EXISTS podium_website_targets (
 project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision > 0), release_id TEXT NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment),
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES podium_website_releases(project_id,tenant_id,environment,id)
) STRICT;
CREATE TABLE IF NOT EXISTS podium_website_promotions (
 project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL,
 revision INTEGER NOT NULL, release_id TEXT NOT NULL, actor TEXT NOT NULL, at INTEGER NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment,revision),
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES podium_website_releases(project_id,tenant_id,environment,id)
) STRICT;
CREATE TABLE IF NOT EXISTS podium_website_events (
 sequence INTEGER PRIMARY KEY, project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL,
 release_id TEXT NOT NULL,status TEXT NOT NULL,attempt INTEGER NOT NULL,at INTEGER NOT NULL,
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES podium_website_releases(project_id,tenant_id,environment,id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS podium_website_events_scope ON podium_website_events(project_id,tenant_id,environment,release_id,sequence);
CREATE TRIGGER IF NOT EXISTS podium_website_event_insert AFTER INSERT ON podium_website_releases
BEGIN
 INSERT INTO podium_website_events(project_id,tenant_id,environment,release_id,status,attempt,at) VALUES(NEW.project_id,NEW.tenant_id,NEW.environment,NEW.id,NEW.status,NEW.attempts,NEW.created_at);
END;
CREATE TRIGGER IF NOT EXISTS podium_website_event_update AFTER UPDATE OF status,attempts ON podium_website_releases
WHEN OLD.status<>NEW.status OR OLD.attempts<>NEW.attempts
BEGIN
 INSERT INTO podium_website_events(project_id,tenant_id,environment,release_id,status,attempt,at) VALUES(NEW.project_id,NEW.tenant_id,NEW.environment,NEW.id,NEW.status,NEW.attempts,CAST(unixepoch('subsec')*1000 AS INTEGER));
END;

CREATE TABLE IF NOT EXISTS podium_website_previews (
 project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL CHECK(environment IN ('development','staging','test')),
 preview TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),release_id TEXT,retired INTEGER NOT NULL CHECK(retired IN (0,1)),
 PRIMARY KEY(project_id,tenant_id,environment,preview),
 FOREIGN KEY(project_id,tenant_id) REFERENCES tenants(project_id,id),
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES podium_website_releases(project_id,tenant_id,environment,id),
 CHECK((retired=1 AND release_id IS NULL) OR (retired=0 AND release_id IS NOT NULL))
) STRICT;
CREATE TABLE IF NOT EXISTS podium_website_preview_lifecycle (
 project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL CHECK(environment IN ('development','staging','test')),
 preview TEXT NOT NULL,repository TEXT NOT NULL,observed_at INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('open','closed')),requires_selection INTEGER NOT NULL CHECK(requires_selection IN (0,1)),
 PRIMARY KEY(project_id,tenant_id,environment,preview),FOREIGN KEY(project_id,tenant_id) REFERENCES tenants(project_id,id)
) STRICT;
CREATE TABLE IF NOT EXISTS podium_website_build_diagnostics (
 sequence INTEGER PRIMARY KEY,project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL,release_id TEXT NOT NULL,
 attempt INTEGER NOT NULL CHECK(attempt BETWEEN 1 AND 3),code TEXT NOT NULL CHECK(code IN ('source-verified','lockfile-validated','sandbox-validated','build-command-completed','archive-validated','source-rejected','dependencies-failed','compiler-failed','output-invalid','sandbox-failed','runner-failed','upload-failed','settlement-failed','cancelled')),at INTEGER NOT NULL,
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES podium_website_releases(project_id,tenant_id,environment,id) ON DELETE CASCADE,
 UNIQUE(project_id,tenant_id,environment,release_id,attempt,code)
) STRICT;
CREATE TABLE IF NOT EXISTS podium_website_build_logs (
 sequence INTEGER PRIMARY KEY,project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL,release_id TEXT NOT NULL,
 attempt INTEGER NOT NULL CHECK(attempt BETWEEN 1 AND 3),stage TEXT NOT NULL CHECK(stage IN ('build-started','build-completed','upload-started','upload-verified','attempt-failed')),at INTEGER NOT NULL,
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES podium_website_releases(project_id,tenant_id,environment,id) ON DELETE CASCADE,
 UNIQUE(project_id,tenant_id,environment,release_id,attempt,stage)
) STRICT;
CREATE TRIGGER IF NOT EXISTS podium_website_outbox AFTER INSERT ON podium_website_events
BEGIN
 INSERT INTO podium_delivery_outbox(project_id,tenant_id,environment,event_key,kind,resource_id,status,revision,at)
 VALUES(NEW.project_id,NEW.tenant_id,NEW.environment,'website:'||NEW.sequence,'website',NEW.release_id,NEW.status,NEW.sequence,NEW.at);
END;
`;
const scopeWhere = 'project_id=? AND tenant_id=? AND environment=?';
const keys = (scope: WebsiteScope) => [scope.projectId,scope.tenantId,scope.environment] as const;
const decode = (row: Record<string, unknown>): WebsiteRelease => ({
 id: String(row.id), plan: JSON.parse(String(row.plan)) as WebsitePlan,
 status: row.status as WebsiteRelease['status'], requestedBy: String(row.requested_by),
 approvedBy: row.approved_by === null ? null : String(row.approved_by),
 createdAt: Number(row.created_at), attempts: Number(row.attempts),
 manifest: row.manifest ? JSON.parse(String(row.manifest)) : null,
 artifactPrefix: row.artifact_prefix === null ? null : String(row.artifact_prefix),
});
function previewKey(scope:WebsiteScope,value:unknown):string {
 if(!['development','staging','test'].includes(scope.environment)||typeof value!=='string'||!/^pr-[1-9][0-9]{0,9}$/.test(value))throw new InputError('Valid non-production preview required.');
 return value;
}
export class WebsiteStore {
  constructor(private readonly db: DatabaseSync, private readonly now = Date.now) {
    db.exec(websiteSchema);db.exec(websiteAwsJournalSchema);
    // An intermediate development checkout may have created the release table before artifact receipts.
    if (!db.prepare('PRAGMA table_info(podium_website_releases)').all().some(row => row.name === 'artifact_prefix'))
      db.exec('ALTER TABLE podium_website_releases ADD COLUMN artifact_prefix TEXT');
  }
  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const value = fn(); this.db.exec('COMMIT'); return value; }
    catch(error) { this.db.exec('ROLLBACK'); throw error; }
  }
  private row(scope: WebsiteScope, id: string) {
    const row = this.db.prepare('SELECT * FROM podium_website_releases WHERE '+scopeWhere+' AND id=?').get(...keys(scope),id);
    if (!row) throw new InputError('Release not found.',404);
    return row;
  }
  inventory(scope: WebsiteScope,query:unknown={}): WebsiteInventory {
    const q=websiteInventoryQuery(query),args:(string|number)[]=[...keys(scope)];
    let sql='SELECT * FROM podium_website_releases WHERE '+scopeWhere;
    if(q.status){sql+=' AND status=?';args.push(q.status);}
    if(q.before){sql+=' AND (created_at < ? OR (created_at = ? AND id < ?))';args.push(q.before.at,q.before.at,q.before.id);}
    const page=inventoryPage(this.db.prepare(sql+' ORDER BY created_at DESC,id DESC LIMIT 101').all(...args).map(decode));
    return { releases:page.operations,nextCursor:page.nextCursor,target: this.target(scope), domains: this.domains(scope) };
  }
  history(scope:WebsiteScope,id:string):WebsiteHistory {
    this.row(scope,id);
    const events=this.db.prepare('SELECT sequence,status,attempt,at FROM podium_website_events WHERE '+scopeWhere+' AND release_id=? ORDER BY sequence DESC LIMIT 100').all(...keys(scope),id).reverse().map(r=>({sequence:Number(r.sequence),status:r.status as WebsiteRelease['status'],attempt:Number(r.attempt),at:Number(r.at)}));
    const promotions=this.db.prepare('SELECT revision,at FROM podium_website_promotions WHERE '+scopeWhere+' AND release_id=? ORDER BY revision DESC LIMIT 100').all(...keys(scope),id).reverse().map(r=>({revision:Number(r.revision),at:Number(r.at)}));
    const buildLogs=this.db.prepare('SELECT sequence,attempt,stage,at FROM podium_website_build_logs WHERE '+scopeWhere+' AND release_id=? ORDER BY sequence').all(...keys(scope),id).map(r=>({sequence:Number(r.sequence),attempt:Number(r.attempt),stage:r.stage as WebsiteBuildStage,at:Number(r.at)}));
    const diagnostics=this.db.prepare('SELECT sequence,attempt,code,at FROM podium_website_build_diagnostics WHERE '+scopeWhere+' AND release_id=? ORDER BY sequence').all(...keys(scope),id).map(r=>({sequence:Number(r.sequence),attempt:Number(r.attempt),code:r.code as WebsiteBuildDiagnosticCode,at:Number(r.at)}));
    return {releaseId:id,events,promotions,buildLogs,diagnostics};
  }
  selectedRelease(scope:WebsiteScope):WebsiteRelease|null {
    return sqliteWebsiteOriginSource(this.db).selectedRelease(scope);
  }
  preview(scope:WebsiteScope,value:unknown):WebsitePreview{
    const preview=previewKey(scope,value),r=this.db.prepare('SELECT revision,release_id,retired FROM podium_website_previews WHERE '+scopeWhere+' AND preview=?').get(...keys(scope),preview);
    const lifecycle=this.db.prepare('SELECT state,requires_selection FROM podium_website_preview_lifecycle WHERE '+scopeWhere+' AND preview=?').get(...keys(scope),preview);
    return {preview,revision:r?Number(r.revision):0,releaseId:r?.release_id&&lifecycle?.requires_selection!==1?String(r.release_id):null,retired:r?.retired===1,suspended:lifecycle?.state==='closed',requiresSelection:lifecycle?.requires_selection===1};
  }
  selectPreview(scope:WebsiteScope,id:string,expected:number,actor:string):WebsitePreview{
    return this.transaction(()=>{
      const release=decode(this.row(scope,id)),preview=previewKey(scope,release.plan.preview),old=this.preview(scope,preview);
      if(!Number.isSafeInteger(expected)||old.revision!==expected||old.retired||old.suspended||release.status!=='ready'||!release.manifest||!release.artifactPrefix||release.requestedBy===actor)throw new InputError('Ready preview, current revision and independent operator required.',409);
      this.db.prepare('INSERT INTO podium_website_previews(project_id,tenant_id,environment,preview,revision,release_id,retired) VALUES(?,?,?,?,?,?,0) ON CONFLICT(project_id,tenant_id,environment,preview) DO UPDATE SET revision=excluded.revision,release_id=excluded.release_id').run(...keys(scope),preview,expected+1,id);
      this.db.prepare('UPDATE podium_website_preview_lifecycle SET requires_selection=0 WHERE '+scopeWhere+' AND preview=?').run(...keys(scope),preview);
      return this.preview(scope,preview);
    });
  }
  /** Observed GitHub lifecycle: close fences work, reopen requires fresh independent selection. */
  observePreview(scope:WebsiteScope,value:unknown,repository:string,state:'open'|'closed',at:number):WebsitePreview{
    const preview=previewKey(scope,value);
    if(!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}$/.test(repository)||!['open','closed'].includes(state)||!Number.isSafeInteger(at)||at<1)throw new InputError('Invalid preview observation.');
    return this.transaction(()=>{
      if(this.db.prepare("SELECT 1 FROM podium_website_releases WHERE "+scopeWhere+" AND json_extract(plan,'$.preview')=? AND json_extract(plan,'$.repository')<>? LIMIT 1").get(...keys(scope),preview,repository))throw new InputError('Preview repository mismatch.',409);
      const prior=this.db.prepare('SELECT repository,state,observed_at FROM podium_website_preview_lifecycle WHERE '+scopeWhere+' AND preview=?').get(...keys(scope),preview);
      if(prior&&prior.repository!==repository)throw new InputError('Preview repository mismatch.',409);
      const old=this.preview(scope,preview);
      if(old.retired||prior&&Number(prior.observed_at)>at)return old;
      // Equal timestamp disagreement is fail-closed; a later observation can reopen.
      if(prior&&Number(prior.observed_at)===at&&(prior.state===state||prior.state==='closed'))return old;
      const changed=!prior||prior.state!==state;
      this.db.prepare('INSERT INTO podium_website_preview_lifecycle(project_id,tenant_id,environment,preview,repository,observed_at,state,requires_selection) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(project_id,tenant_id,environment,preview) DO UPDATE SET observed_at=excluded.observed_at,state=excluded.state,requires_selection=CASE WHEN podium_website_preview_lifecycle.state<>excluded.state THEN 1 ELSE podium_website_preview_lifecycle.requires_selection END').run(...keys(scope),preview,repository,at,state,1);
      if(changed){
        this.db.prepare('UPDATE podium_website_previews SET revision=revision+1 WHERE '+scopeWhere+' AND preview=?').run(...keys(scope),preview);
        if(state==='closed')this.db.prepare("UPDATE podium_website_releases SET status='dead',lease_token=NULL,lease_until=NULL WHERE "+scopeWhere+" AND json_extract(plan,'$.preview')=? AND status IN ('awaiting-approval','queued','running')").run(...keys(scope),preview);
      }
      return this.preview(scope,preview);
    });
  }
  /** Terminal preview retirement; artifacts retained for separate garbage collection. */
  retirePreview(scope:WebsiteScope,value:unknown,repository?:string):WebsitePreview{
    const preview=previewKey(scope,value);
    return this.transaction(()=>{
      if(repository!==undefined&&this.db.prepare("SELECT 1 FROM podium_website_releases WHERE "+scopeWhere+" AND json_extract(plan,'$.preview')=? AND json_extract(plan,'$.repository')<>? LIMIT 1").get(...keys(scope),preview,repository))throw new InputError('Preview repository mismatch.',409);
      const old=this.preview(scope,preview);if(old.retired)return old;
      this.db.prepare('INSERT INTO podium_website_previews(project_id,tenant_id,environment,preview,revision,release_id,retired) VALUES(?,?,?,?,?,NULL,1) ON CONFLICT(project_id,tenant_id,environment,preview) DO UPDATE SET revision=excluded.revision,release_id=NULL,retired=1').run(...keys(scope),preview,old.revision+1);
      this.db.prepare("UPDATE podium_website_releases SET status='dead',lease_token=NULL,lease_until=NULL WHERE "+scopeWhere+" AND json_extract(plan,'$.preview')=? AND status IN ('awaiting-approval','queued','running')").run(...keys(scope),preview);
      return this.preview(scope,preview);
    });
  }
  selectedPreview(scope:WebsiteScope,value:string):WebsiteRelease|null{return sqliteWebsiteOriginSource(this.db).selectedPreview(scope,value);}
  getRelease(scope:WebsiteScope,id:string):WebsiteRelease{return decode(this.row(scope,id));}
  private domainView(row: Record<string,unknown>): WebsiteDomain {
    const domain = String(row.domain);
    return {domain,status:row.status as WebsiteDomain['status'],challenge:domainChallenge(domain,String(row.token))};
  }
  domains(scope: WebsiteScope): WebsiteDomain[] {
    const domains=this.db.prepare('SELECT domain,token,status FROM podium_website_domains WHERE '+scopeWhere+' ORDER BY domain LIMIT 100').all(...keys(scope)).map(row=>this.domainView(row));
    const dispatch=this.db.prepare('SELECT domain,action,state,count(*) AS count FROM podium_website_aws_dispatch WHERE '+scopeWhere+' GROUP BY domain,action,state ORDER BY domain,action,state').all(...keys(scope));
    return domainDispatchInventory(domains,dispatch);
  }
  requestDomain(scope: WebsiteScope, value: unknown) {
    if (typeof value !== 'string' || !validDomain(value)) throw new InputError('Provide a lowercase fully qualified domain.');
    return this.transaction(()=>{
      const old=this.db.prepare('SELECT domain,token,status FROM podium_website_domains WHERE '+scopeWhere+' AND domain=?').get(...keys(scope),value);
      if(old) return this.domainView(old);
      if(Number(this.db.prepare('SELECT count(*) AS n FROM podium_website_domains WHERE '+scopeWhere).get(...keys(scope))?.n)>=100)
        throw new InputError('Domain quota exceeded.',409);
      const token=randomBytes(32).toString('hex');
      this.db.prepare('INSERT INTO podium_website_domains(project_id,tenant_id,environment,domain,token,status) VALUES(?,?,?,?,?,?)').run(...keys(scope),value,token,'pending');
      return this.domainView({domain:value,token,status:'pending'});
    });
  }
  async verifyDomain(scope: WebsiteScope, value: unknown, verify: (domain:string,token:string)=>Promise<boolean>) {
    if(typeof value!=='string'||!validDomain(value)) throw new InputError('Invalid domain.');
    const row=this.db.prepare('SELECT domain,token,status FROM podium_website_domains WHERE '+scopeWhere+' AND domain=?').get(...keys(scope),value);
    if(!row) throw new InputError('Domain not found.',404);
    const token=String(row.token);
    if(!await verify(value,token)) throw new InputError('DNS TXT proof not found.',409);
    return this.transaction(()=>{
      const existing=this.db.prepare("SELECT project_id,tenant_id,environment FROM podium_website_domains WHERE domain=? AND status='verified'").get(value);
      if(existing&&(existing.project_id!==scope.projectId||existing.tenant_id!==scope.tenantId||existing.environment!==scope.environment)) throw new InputError('Domain already assigned.',409);
      const changed=this.db.prepare("UPDATE podium_website_domains SET status='verified' WHERE "+scopeWhere+" AND domain=? AND token=?").run(...keys(scope),value,token).changes;
      if(!changed)throw new InputError('Domain challenge changed.',409);
      return this.domainView({domain:value,token,status:'verified'});
    });
  }
  private target(scope: WebsiteScope): WebsiteTarget {
    const row = this.db.prepare('SELECT revision,release_id FROM podium_website_targets WHERE '+scopeWhere).get(...keys(scope));
    return row ? { revision: Number(row.revision), releaseId: String(row.release_id) } : { revision: 0, releaseId: null };
  }
  request(scope: WebsiteScope, actor: string, idem: unknown, raw: unknown): WebsiteRelease {
    if (typeof idem !== 'string' || !/^[a-zA-Z0-9_-]{16,100}$/.test(idem)) throw new InputError('Valid idempotency key required.');
    const plan = websitePlan(raw), hash = sha256(JSON.stringify(plan));
    if (scope.environment === 'production' && plan.preview !== null) throw new InputError('Preview requires a non-production environment.');
    return this.transaction(() => {
      const old = this.db.prepare('SELECT * FROM podium_website_releases WHERE '+scopeWhere+' AND requested_by=? AND idem=?').get(...keys(scope),actor,idem);
      if (old) {
        if (old.request_hash !== hash) throw new InputError('Idempotency conflict.',409);
        return decode(old);
      }
      if(plan.preview!==null){const state=this.preview(scope,plan.preview);const binding=this.db.prepare('SELECT repository FROM podium_website_preview_lifecycle WHERE '+scopeWhere+' AND preview=?').get(...keys(scope),plan.preview);if(state.retired||state.suspended||binding&&binding.repository!==plan.repository)throw new InputError('Preview is unavailable or repository is mismatched.',409);}
      const active=Number(this.db.prepare("SELECT count(*) AS n FROM podium_website_releases WHERE "+scopeWhere+" AND status IN ('awaiting-approval','queued','running')").get(...keys(scope))?.n);
      if(active>=50)throw new InputError('Active website release quota exceeded.',409);
      const id = randomUUID();
      this.db.prepare('INSERT INTO podium_website_releases(project_id,tenant_id,environment,id,idem,request_hash,plan,status,requested_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(...keys(scope),id,idem,hash,JSON.stringify(plan),'awaiting-approval',actor,this.now());
      return decode(this.row(scope,id));
    });
  }
  approve(scope: WebsiteScope, id: string, actor: string): WebsiteRelease {
    return this.transaction(() => {
      const row = this.row(scope,id);
      if (row.requested_by === actor || row.status !== 'awaiting-approval') throw new InputError('Independent approval of a pending release required.',409);
      this.db.prepare("UPDATE podium_website_releases SET status='queued',approved_by=? WHERE "+scopeWhere+" AND id=?").run(actor,...keys(scope),id);
      return decode(this.row(scope,id));
    });
  }
  /** The release row is the durable queue: enqueue and business state are one transaction. Only isolated workers may call this. */
  claim(scope: WebsiteScope) {
    return this.transaction(() => {
      const now = this.now();
      this.db.prepare("UPDATE podium_website_releases SET status='dead',lease_token=NULL,lease_until=NULL WHERE "+scopeWhere+" AND status='running' AND lease_until<=? AND attempts>=3").run(...keys(scope),now);
      const row = this.db.prepare("SELECT * FROM podium_website_releases WHERE "+scopeWhere+" AND attempts<3 AND (status='queued' OR (status='running' AND lease_until<=?)) ORDER BY created_at,id LIMIT 1").get(...keys(scope),now);
      if (!row) return null;
      const token = randomUUID();
      this.db.prepare("UPDATE podium_website_releases SET status='running',attempts=attempts+1,lease_token=?,lease_until=? WHERE "+scopeWhere+" AND id=?").run(token,now+60000,...keys(scope),String(row.id));
      return { release: decode(this.row(scope,String(row.id))), token };
    });
  }
  recordBuildDiagnostic(scope:WebsiteScope,id:string,token:string,code:WebsiteBuildDiagnosticCode){
    if(!websiteBuildDiagnosticCodes.includes(code))throw new InputError('Invalid build diagnostic.');
    return this.transaction(()=>{
      const r=this.row(scope,id),now=this.now();
      if(r.status!=='running'||r.lease_token!==token||Number(r.lease_until)<=now)throw new InputError('Worker lease expired or fenced.',409);
      this.db.prepare('INSERT INTO podium_website_build_diagnostics(project_id,tenant_id,environment,release_id,attempt,code,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(project_id,tenant_id,environment,release_id,attempt,code) DO NOTHING').run(...keys(scope),id,Number(r.attempts),code,now);
    });
  }
  recordBuildStage(scope:WebsiteScope,id:string,token:string,stage:WebsiteBuildStage){
    if(!websiteBuildStages.includes(stage))throw new InputError('Invalid build stage.');
    return this.transaction(()=>{
      const r=this.row(scope,id),now=this.now();
      if(r.status!=='running'||r.lease_token!==token||Number(r.lease_until)<=now)throw new InputError('Worker lease expired or fenced.',409);
      this.db.prepare('INSERT INTO podium_website_build_logs(project_id,tenant_id,environment,release_id,attempt,stage,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(project_id,tenant_id,environment,release_id,attempt,stage) DO NOTHING').run(...keys(scope),id,Number(r.attempts),stage,now);
    });
  }
  heartbeat(scope: WebsiteScope,id: string,token: string) {
    const now = this.now();
    return this.db.prepare("UPDATE podium_website_releases SET lease_until=? WHERE "+scopeWhere+" AND id=? AND status='running' AND lease_token=? AND lease_until>?").run(now+60000,...keys(scope),id,token,now).changes === 1;
  }
  /** Called only after trusted artifact verification; no browser route exposes this operation. */
  finish(scope: WebsiteScope,id: string,token: string,files: unknown, artifactPrefix?: string) {
    const manifest = artifactManifest(files);
    if(artifactPrefix !== undefined && artifactPrefix !== 'flow/'+id+'/'+token+'/'+manifest.digest+'/') throw new InputError('Invalid artifact prefix.');
    const changed = this.db.prepare("UPDATE podium_website_releases SET status='ready',manifest=?,artifact_prefix=?,lease_token=NULL,lease_until=NULL WHERE "+scopeWhere+" AND id=? AND status='running' AND lease_token=? AND lease_until>?").run(JSON.stringify(manifest),artifactPrefix ?? null,...keys(scope),id,token,this.now()).changes;
    if (!changed) throw new InputError('Worker lease expired or fenced.',409);
    return decode(this.row(scope,id));
  }
  fail(scope: WebsiteScope,id: string,token: string) {
    const changed = this.db.prepare("UPDATE podium_website_releases SET status=CASE WHEN attempts>=3 THEN 'dead' ELSE 'queued' END,lease_token=NULL,lease_until=NULL WHERE "+scopeWhere+" AND id=? AND status='running' AND lease_token=? AND lease_until>?").run(...keys(scope),id,token,this.now()).changes;
    if (!changed) throw new InputError('Worker lease expired or fenced.',409);
  }
  /** Metadata CAS only; a separate provider must verify traffic before activation is exposed. */
  selectRelease(scope: WebsiteScope,id: string,expected: number,actor: string) {
    return this.transaction(() => {
      const row = this.row(scope,id), target = this.target(scope);
      if (!Number.isSafeInteger(expected) || target.revision !== expected || row.status !== 'ready' ||
          !row.manifest || decode(row).plan.preview !== null || row.requested_by === actor)
        throw new InputError('Ready non-preview release, independent operator and current revision required.',409);
      const next = expected+1;
      this.db.prepare('INSERT INTO podium_website_targets(project_id,tenant_id,environment,revision,release_id) VALUES(?,?,?,?,?) ON CONFLICT(project_id,tenant_id,environment) DO UPDATE SET revision=excluded.revision,release_id=excluded.release_id').run(...keys(scope),next,id);
      this.db.prepare('INSERT INTO podium_website_promotions(project_id,tenant_id,environment,revision,release_id,actor,at) VALUES(?,?,?,?,?,?,?)').run(...keys(scope),next,id,actor,this.now());
      return this.target(scope);
    });
  }
}

/** Read-only data-plane accessor. Unlike WebsiteStore construction, no schema writes are performed. */
export function sqliteWebsiteOriginSource(db:DatabaseSync){
 return {selectedPreview(scope:WebsiteScope,value:string):WebsiteRelease|null{
    const preview=previewKey(scope,value),row=db.prepare('SELECT r.* FROM podium_website_previews t JOIN podium_website_releases r ON r.project_id=t.project_id AND r.tenant_id=t.tenant_id AND r.environment=t.environment AND r.id=t.release_id WHERE t.project_id=? AND t.tenant_id=? AND t.environment=? AND t.preview=? AND t.retired=0 AND NOT EXISTS(SELECT 1 FROM podium_website_preview_lifecycle l WHERE l.project_id=t.project_id AND l.tenant_id=t.tenant_id AND l.environment=t.environment AND l.preview=t.preview AND (l.state=\'closed\' OR l.requires_selection=1))').get(...keys(scope),preview);
    return row?decode(row):null;
  },selectedRelease(scope:WebsiteScope):WebsiteRelease|null{
  const row=db.prepare('SELECT r.* FROM podium_website_targets t JOIN podium_website_releases r ON r.project_id=t.project_id AND r.tenant_id=t.tenant_id AND r.environment=t.environment AND r.id=t.release_id WHERE t.project_id=? AND t.tenant_id=? AND t.environment=?').get(...keys(scope));
  return row?decode(row):null;
 }};
}
