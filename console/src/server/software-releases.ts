import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ConsoleSoftwareRelease } from '@saplings/types/console';
import { createSourceArchive } from '@saplings/mcp';
import { InputError } from './input.js';
import {
  validReleaseVersion, emptyGovernance, releaseChannel, canReadRelease, requireTeam,
  repositoryProposal, approveRepository, verifyArtifactId, provenanceStatement, publishChecks,
  rejectionReason, checkSupersession, checkDeprecation,
  type ReleaseActor, type ReleaseGovernance,
} from '../release-policy.js';
import { configuredReleaseRepositoryHost, type ReleaseRepositoryHost } from './release-repository-host.js';

export { validReleaseVersion } from '../release-policy.js';
const columns = 'id, project_id AS projectId, name, version, owner, profile, digest, file_count AS fileCount, revision, status, created_by AS createdBy, created_at AS createdAt, decided_by AS decidedBy, decided_at AS decidedAt';
type Draft = Pick<ConsoleSoftwareRelease,'name'|'version'|'owner'|'profile'|'digest'|'fileCount'>;
type Action = 'publish'|'archive'|'repository-propose'|'repository-approve'|'sign'|'reject'|'reopen'|'deprecate';
const schema = `
CREATE TABLE IF NOT EXISTS software_release_governance (
  project_id TEXT NOT NULL, release_id TEXT NOT NULL, metadata TEXT NOT NULL CHECK(json_valid(metadata)),
  PRIMARY KEY(project_id,release_id), FOREIGN KEY(project_id,release_id) REFERENCES software_releases(project_id,id)
) STRICT;
CREATE TABLE IF NOT EXISTS software_release_governance_events (
  project_id TEXT NOT NULL, release_id TEXT NOT NULL, revision INTEGER NOT NULL,
  action TEXT NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL, detail TEXT,
  PRIMARY KEY(project_id,release_id,revision),
  FOREIGN KEY(project_id,release_id) REFERENCES software_releases(project_id,id)
) STRICT;
CREATE TRIGGER IF NOT EXISTS release_governance_events_no_update BEFORE UPDATE ON software_release_governance_events
BEGIN SELECT RAISE(ABORT,'Release governance events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS release_governance_events_no_delete BEFORE DELETE ON software_release_governance_events
BEGIN SELECT RAISE(ABORT,'Release governance events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS release_artifact_identity_immutable BEFORE UPDATE ON software_release_governance
WHEN json_extract(OLD.metadata,'$.artifactId') IS NOT json_extract(NEW.metadata,'$.artifactId')
BEGIN SELECT RAISE(ABORT,'Release artifact identity is immutable'); END;
`;
const digest = (data:string) => createHash('sha256').update(data).digest('hex');
function fail(message:string,status=409):never {throw new InputError(message,status);}
function checked<T>(fn:()=>T):T {try{return fn();}catch(error){if(error instanceof InputError)throw error;throw new InputError(error instanceof Error?error.message:'Release policy denied.',409);}}

export class SoftwareReleaseStore {
  private host = configuredReleaseRepositoryHost();
  constructor(private readonly db:DatabaseSync){db.exec(schema);}
  /** Trusted host injection for deterministic fixtures; never exposed through an HTTP request. */
  configureRepositoryHost(host:ReleaseRepositoryHost){
    if(this.host)throw Error('Release repository host already configured.');
    this.host=host;
  }
  private tx<T>(fn:()=>T):T {
    this.db.exec('BEGIN IMMEDIATE');
    try{const result=fn();this.db.exec('COMMIT');return result;}
    catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  private get(project:string,id:string){
    const row=this.db.prepare('SELECT '+columns+' FROM software_releases WHERE project_id=? AND id=?')
      .get(project,id) as unknown as ConsoleSoftwareRelease|undefined;
    if(!row)throw new InputError('Release not found.',404);
    return row;
  }
  private owner(project:string,team:string){
    const row=this.db.prepare('SELECT owner FROM developer_teams WHERE project_id=? AND id=?').get(project,team);
    return typeof row?.owner==='string'?row.owner:undefined;
  }
  private metadata(project:string,id:string):ReleaseGovernance{
    const row=this.db.prepare('SELECT metadata FROM software_release_governance WHERE project_id=? AND release_id=?').get(project,id);
    return row?JSON.parse(String(row.metadata)) as ReleaseGovernance:emptyGovernance();
  }
  private published(project:string,id:string){
    return Boolean(this.db.prepare("SELECT 1 FROM software_release_events WHERE project_id=? AND release_id=? AND action='publish'").get(project,id));
  }
  private visible(release:ConsoleSoftwareRelease,actor:ReleaseActor){
    if(!canReadRelease(release,actor,this.owner(release.projectId,release.owner),this.published(release.projectId,release.id)))
      throw new InputError('Release not found.',404);
  }
  private versionFor(project:string,id:string|null){
    if(!id)return null;
    const row=this.db.prepare('SELECT version FROM software_releases WHERE project_id=? AND id=?').get(project,id);
    return typeof row?.version==='string'?row.version:null;
  }
  private view(release:ConsoleSoftwareRelease){
    const governance=this.metadata(release.projectId,release.id);
    const {provenance,...rest}=governance;
    return {...release,governance:{...rest,provenance:provenance.state==='signed'?
      {state:'signed' as const,keyId:provenance.keyId}:{state:'unsigned' as const}},
      channel:releaseChannel(release.version,this.published(release.projectId,release.id)),
      supersedesVersion:this.versionFor(release.projectId,governance.supersedes),
      replacementVersion:this.versionFor(release.projectId,governance.deprecatedBy)};
  }
  list(project:string,after?:string,actor?:ReleaseActor){
    // Filter before keyset pagination: no hidden draft IDs or count leaks.
    const rows=this.db.prepare('SELECT '+columns+
      " FROM software_releases WHERE project_id=? AND id>? AND (?=1 OR created_by=? OR EXISTS(SELECT 1 FROM developer_teams t WHERE t.project_id=software_releases.project_id AND t.id=software_releases.owner AND t.owner=?) OR EXISTS(SELECT 1 FROM software_release_events e WHERE e.project_id=software_releases.project_id AND e.release_id=software_releases.id AND e.action='publish')) ORDER BY id LIMIT 51")
      .all(project,after??'',!actor||['admin','operator'].includes(actor.role)?1:0,actor?.id??'',actor?.id??'') as unknown as ConsoleSoftwareRelease[];
    const items=rows.slice(0,50).map(r=>this.view(r));
    return {items,next:rows.length>50?items[49].id:null};
  }
  history(project:string,id:string,after=0,actor?:ReleaseActor){
    const release=this.get(project,id);if(actor)this.visible(release,actor);
    const rows=this.db.prepare('SELECT revision,action,actor,at,NULL AS detail FROM software_release_events WHERE project_id=? AND release_id=? AND revision>? UNION ALL SELECT revision,action,actor,at,detail FROM software_release_governance_events WHERE project_id=? AND release_id=? AND revision>? ORDER BY revision LIMIT 51')
      .all(project,id,after,project,id,after);
    const items=rows.slice(0,50);
    return {items,next:rows.length>50?items[49].revision:null};
  }
  private event(project:string,id:string,revision:number,action:string,actor:string,at:string,detail:string|null=null){
    if(['create','publish','archive'].includes(action))
      this.db.prepare('INSERT INTO software_release_events(project_id,release_id,revision,action,actor,at) VALUES(?,?,?,?,?,?)').run(project,id,revision,action,actor,at);
    else this.db.prepare('INSERT INTO software_release_governance_events(project_id,release_id,revision,action,actor,at,detail) VALUES(?,?,?,?,?,?,?)').run(project,id,revision,action,actor,at,detail);
  }
  private saveMetadata(project:string,id:string,g:ReleaseGovernance){
    this.db.prepare('INSERT INTO software_release_governance(project_id,release_id,metadata) VALUES(?,?,?) ON CONFLICT(project_id,release_id) DO UPDATE SET metadata=excluded.metadata').run(project,id,JSON.stringify(g));
  }
  create(project:string,actor:string,draft:Draft,plan?:unknown){
    if(!validReleaseVersion(draft.version))throw new InputError('Invalid release version.');
    return this.tx(()=>{
      checked(()=>requireTeam(this.owner(project,draft.owner)));
      const id=randomUUID(),at=new Date().toISOString();
      const result=this.db.prepare("INSERT INTO software_releases(project_id,id,name,version,owner,profile,digest,file_count,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,'draft',?,?) ON CONFLICT(project_id,name,version) DO NOTHING")
        .run(project,id,draft.name,draft.version,draft.owner,draft.profile,draft.digest,draft.fileCount,actor,at);
      if(!result.changes)fail('This release version already exists.');
      const g=emptyGovernance();
      if(plan!==undefined){
        const json=JSON.stringify(plan);
        if(digest(json)!==draft.digest)fail('Release source integrity mismatch.');
        const archive=createSourceArchive(plan);
        if(archive.manifest.files.length!==draft.fileCount)fail('Release source file count mismatch.');
        g.artifactId='sha256:'+archive.sha256;
        this.db.prepare('INSERT INTO software_release_sources(project_id,release_id,plan) VALUES(?,?,?)').run(project,id,json);
      }
      this.db.prepare('INSERT INTO software_release_governance(project_id,release_id,metadata) VALUES(?,?,?)').run(project,id,JSON.stringify(g));
      this.event(project,id,1,'create',actor,at);
      return this.view(this.get(project,id));
    });
  }
  source(project:string,id:string,actor?:ReleaseActor){
    const release=this.get(project,id);if(actor)this.visible(release,actor);
    const row=this.db.prepare('SELECT plan FROM software_release_sources WHERE project_id=? AND release_id=?').get(project,id) as {plan:string}|undefined;
    if(!row)throw new InputError('Source unavailable for this legacy release.',404);
    if(digest(row.plan)!==release.digest)fail('Release source integrity mismatch.');
    const plan=JSON.parse(row.plan) as unknown,archive=createSourceArchive(plan),g=this.metadata(project,id);
    if(g.artifactId!==null && !verifyArtifactId(g.artifactId,archive.sha256))fail('Release archive integrity mismatch.');
    return {release,plan,artifactId:g.artifactId,...archive};
  }
  preflight(project:string,id:string,actor:ReleaseActor){
    const release=this.get(project,id);this.visible(release,actor);
    const g=this.metadata(project,id);let artifactValid=false;
    try{const source=this.source(project,id);artifactValid=verifyArtifactId(g.artifactId,source.sha256);}catch{/* fail closed */}
    const checks=publishChecks(g,this.owner(project,release.owner),artifactValid);
    checks.push({key:'draft',ok:release.status==='draft'},{key:'independent-publisher',ok:release.createdBy!==actor.id&&['admin','operator'].includes(actor.role)});
    const statement=g.repository?.approvedBy&&g.artifactId?provenanceStatement(release,g):null;
    return {revision:release.revision,checks,ready:checks.every(c=>c.ok),statement};
  }
  async proposeRepository(project:string,id:string,actor:ReleaseActor,revision:number,commit:unknown){
    const current=this.get(project,id);this.visible(current,actor);
    if(actor.role!=='admin'&&(actor.role!=='editor'||current.createdBy!==actor.id&&this.owner(project,current.owner)!==actor.id))
      fail('Release author or team owner required.',403);
    if(current.status!=='draft'||current.revision!==revision)fail('Release changed.');
    if(typeof commit!=='string'||!this.host)throw new InputError('Trusted repository resolution is unavailable.',503);
    const binding=await this.host.resolve(project,current.name,commit);
    return this.change(project,id,actor,revision,'repository-propose',{binding,commit});
  }
  private change(project:string,id:string,actor:ReleaseActor,revision:number,action:Action,input:Record<string,unknown>={}){
    return this.tx(()=>{
      const current=this.get(project,id);this.visible(current,actor);
      if(current.revision!==revision)fail('Release changed; reload before continuing.');
      const g=this.metadata(project,id),owner=this.owner(project,current.owner);
      const reviewer=['admin','operator'].includes(actor.role);
      let status=current.status,detail:string|null=null;
      if(action==='repository-propose'){
        if(current.status!=='draft'||(actor.role!=='admin'&&(actor.role!=='editor'||(current.createdBy!==actor.id&&owner!==actor.id))))fail('Repository proposal denied.',403);
        if(!g.artifactId||g.repository?.approvedBy)fail('Repository association cannot be replaced after approval.');
        g.repository=checked(()=>repositoryProposal(input.binding as {id:string;name:string},String(input.commit),actor.id));
        detail=JSON.stringify(g.repository);
      }else if(action==='repository-approve'){
        if(current.status!=='draft'||!g.repository||!['admin','editor','operator'].includes(actor.role))fail('No pending repository review.');
        g.repository=checked(()=>approveRepository(g.repository!,actor.id,requireTeam(owner)));
        detail=JSON.stringify(g.repository);
      }else if(action==='sign'){
        if(!reviewer||current.status!=='draft'||g.provenance.state==='signed'||!this.host)fail('Signature operation denied.',403);
        const {keyId,signature}=input;
        if(typeof keyId!=='string'||typeof signature!=='string'||!this.host.verify(checked(()=>provenanceStatement(current,g)),keyId,signature))
          fail('Invalid provenance signature.');
        g.provenance={state:'signed',keyId,signature};detail=keyId;
      }else if(action==='reject'){
        if(!reviewer||current.status!=='draft'||current.createdBy===actor.id||g.rejection)fail('Independent draft rejection required.',403);
        g.rejection=checked(()=>rejectionReason(input.reason));detail=g.rejection;
      }else if(action==='reopen'){
        if(current.status!=='draft'||!g.rejection||!['admin','editor'].includes(actor.role)||(current.createdBy!==actor.id&&owner!==actor.id))fail('Rejected draft author or owner required.',403);
        g.rejection=null;
      }else if(action==='publish'){
        if(!reviewer||current.createdBy===actor.id)fail('Independent release publisher required.',403);
        if(current.status!=='draft')fail('Invalid release transition.');
        this.source(project,id);
        if(!this.preflight(project,id,actor).ready)fail('Publish preflight failed.');
        if(input.supersedes!==undefined){
          if(typeof input.supersedes!=='string')fail('Invalid supersession reference.');
          const previous=this.get(project,input.supersedes as string);
          checked(()=>checkSupersession(current,previous));
          g.supersedes=previous.id;detail=previous.id;
        }
        status='published';
      }else if(action==='deprecate'){
        if(!reviewer||current.status!=='published'||g.deprecatedBy||typeof input.replacement!=='string')fail('Invalid deprecation transition.');
        const replacement=this.get(project,input.replacement as string);
        checked(()=>checkDeprecation(current,replacement,this.metadata(project,replacement.id)));
        g.deprecatedBy=replacement.id;detail=replacement.id;
      }else if(action==='archive'){
        if(!reviewer||current.status==='archived')fail('Invalid release transition.');
        status='archived';
      }else fail('Unknown release action.');
      this.saveMetadata(project,id,g);
      const at=new Date().toISOString();
      const result=this.db.prepare('UPDATE software_releases SET status=?,revision=revision+1,decided_by=?,decided_at=? WHERE project_id=? AND id=? AND revision=?')
        .run(status,actor.id,at,project,id,revision);
      if(!result.changes)fail('Release changed.');
      this.event(project,id,revision+1,action,actor.id,at,detail);
      return this.view(this.get(project,id));
    });
  }
  operate(project:string,id:string,actor:ReleaseActor,revision:number,action:Exclude<Action,'repository-propose'>,input:Record<string,unknown>={}){
    return this.change(project,id,actor,revision,action,input);
  }
  /** Compatibility for trusted internal callers; all HTTP calls use authenticated actor roles. */
  transition(project:string,id:string,actor:string,revision:number,action:'publish'|'archive'){
    return this.operate(project,id,{id:actor,role:'operator'},revision,action);
  }
}
