import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { GeneratedFile } from '@saplings/mcp';
import type { LiveOperation, LiveStage, ProvisioningPreview } from '../../../project-provisioning.js';
import { InputError } from '../../input.js';
import { canonicalFiles, planDigest, validateInput } from './preview.js';
import { ScmFailure, type ScmProvider } from './github.js';

type Row = {data:string;files:string;request_key:string};
const stages: LiveStage[] = ['create','publish','verify','govern','register'];
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

/** Host qualification gates bind each approved template to the exact catalog snapshot digest. */
export type Qualification = Partial<Record<'api-as-a-service'|'internal-enterprise-tools'|'mobile-saas',string>>;
export class LiveProvisioning {
  constructor(private readonly db: DatabaseSync, private readonly now = Date.now) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS project_provisioning_live (
        id TEXT PRIMARY KEY, actor TEXT NOT NULL, request_key TEXT NOT NULL, preview_id TEXT NOT NULL UNIQUE,
        project_id TEXT NOT NULL UNIQUE, destination TEXT NOT NULL UNIQUE, data TEXT NOT NULL,
        files TEXT NOT NULL, UNIQUE(actor,request_key)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS project_provisioning_bindings (
        project_id TEXT PRIMARY KEY REFERENCES projects(id), repository_id TEXT NOT NULL UNIQUE,
        repository_url TEXT NOT NULL, commit_sha TEXT NOT NULL, category TEXT NOT NULL,
        foundation TEXT NOT NULL, source_commit TEXT NOT NULL, digest TEXT NOT NULL
      ) STRICT;
    `);
  }
  private tx<T>(fn:()=>T):T {
    this.db.exec('BEGIN IMMEDIATE');
    try {const value=fn();this.db.exec('COMMIT');return value;}
    catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  private row(actor:string,id:string):Row {
    if(!uuid.test(id)) throw new InputError('Invalid operation ID.');
    const row=this.db.prepare('SELECT data,files,request_key FROM project_provisioning_live WHERE actor=? AND id=?').get(actor,id) as Row|undefined;
    if(!row)throw new InputError('Provisioning operation not found.',404);
    return row;
  }
  private save(op:LiveOperation) {
    op.updatedAt=this.now();
    this.db.prepare('UPDATE project_provisioning_live SET data=? WHERE id=?').run(JSON.stringify(op),op.id);
  }
  list(actor:string):LiveOperation[] {
    return (this.db.prepare('SELECT data FROM project_provisioning_live WHERE actor=? ORDER BY rowid DESC LIMIT 50').all(actor) as {data:string}[]).map(r=>JSON.parse(r.data) as LiveOperation);
  }
  submit(actor:string, key:string, preview:ProvisioningPreview, files:GeneratedFile[], owners:readonly string[], qualified:Qualification):LiveOperation {
    if(!uuid.test(key))throw new InputError('Invalid request key.');
    validateInput(preview.input,owners);
    if(!preview.sourceCommit || qualified[preview.input.category]!==preview.snapshotDigest)
      throw new InputError('Existing template snapshot is not approved for live provisioning.',409);
    if(planDigest(preview.input,preview.snapshotDigest,preview.sourceCommit,canonicalFiles(files))!==preview.digest)
      throw new InputError('Reviewed artifact changed.',409);
    return this.tx(()=>{
      const previous=this.db.prepare('SELECT data FROM project_provisioning_live WHERE actor=? AND request_key=?').get(actor,key) as {data:string}|undefined;
      if(previous){
        const op=JSON.parse(previous.data) as LiveOperation;
        if(op.previewId!==preview.id||op.digest!==preview.digest)throw new InputError('Idempotency conflict.',409);
        return op;
      }
      const destination=preview.input.owner+'/'+preview.input.repository;
      if(this.db.prepare('SELECT 1 FROM projects WHERE id=?').get(preview.input.id) ||
          this.db.prepare('SELECT 1 FROM project_provisioning_live WHERE project_id=? OR destination=? OR preview_id=?').get(preview.input.id,destination,preview.id))
        throw new InputError('Project, destination or review already reserved.',409);
      const count=this.db.prepare('SELECT count(*) AS n FROM project_provisioning_live').get() as {n:number};
      if(count.n>=1000)throw new InputError('Provisioning capacity reached.',429);
      const op:LiveOperation={id:randomUUID(),actor,input:preview.input,previewId:preview.id,digest:preview.digest,
        sourceCommit:preview.sourceCommit!,snapshotDigest:preview.snapshotDigest,mode:'live',state:'queued',stage:'create',
        createdAt:this.now(),updatedAt:this.now(),journal:[]};
      this.db.prepare('INSERT INTO project_provisioning_live VALUES (?,?,?,?,?,?,?,?)')
        .run(op.id,actor,key,preview.id,op.input.id,destination,JSON.stringify(op),JSON.stringify(files));
      return op;
    });
  }
  replay(actor:string,key:string,previewId:string,digest:string,owners:readonly string[]):LiveOperation|undefined {
    const row=this.db.prepare('SELECT data FROM project_provisioning_live WHERE actor=? AND request_key=?').get(actor,key) as {data:string}|undefined;
    if(!row)return;
    const op=JSON.parse(row.data) as LiveOperation;
    if(op.previewId!==previewId||op.digest!==digest)throw new InputError('Idempotency conflict.',409);
    validateInput(op.input,owners);
    return op;
  }
  cancel(actor:string,id:string):LiveOperation {
    return this.tx(()=>{
      const op=JSON.parse(this.row(actor,id).data) as LiveOperation;
      if(op.state!=='queued'||op.stage!=='create')throw new InputError('Cannot cancel after remote execution has begun.',409);
      op.state='cancelled';this.save(op);return op;
    });
  }
  async advance(actor:string,id:string,provider:ScmProvider,owners:readonly string[],qualified:Qualification):Promise<LiveOperation> {
    const {op,files}=this.tx(()=>{
      const row=this.row(actor,id);
      const op=JSON.parse(row.data) as LiveOperation;
      validateInput(op.input,owners);
      if(qualified[op.input.category]!==op.snapshotDigest)throw new InputError('Template qualification no longer valid.',409);
      if(op.state!=='queued')throw new InputError('Operation is not available to advance; uncertain steps require operator investigation.',409);
      const files=canonicalFiles(JSON.parse(row.files));
      if(planDigest(op.input,op.snapshotDigest,op.sourceCommit,files)!==op.digest)throw new InputError('Artifact integrity failure.',409);
      if(op.stage==='create'&&this.db.prepare('SELECT 1 FROM projects WHERE id=?').get(op.input.id))
        throw new InputError('Project already exists.',409);
      op.state='running';op.journal.push({stage:op.stage,outcome:'started',at:this.now()});this.save(op);
      return {op,files};
    });
    // Persist RUNNING before any remote side effect. Never automatically replay a stranded RUNNING step.
    try {
      if(op.stage==='create')op.repository=await provider.create(op.input,op.id);
      else if(op.stage==='publish')op.commit=await provider.publish(op.input,op.repository!,files);
      else if(op.stage==='verify')await provider.verify(op.input,op.repository!,op.commit!,files);
      else if(op.stage==='govern'){
        await provider.govern(op.input,op.repository!);
        await provider.verify(op.input,op.repository!,op.commit!,files);
      } else {
        // A separate request may be much later than verification. Recheck remote state before local registration.
        await provider.verify(op.input,op.repository!,op.commit!,files);
      }
      return this.tx(()=>{
        const latest=JSON.parse(this.row(actor,id).data) as LiveOperation;
        if(latest.state!=='running'||latest.stage!==op.stage)throw new InputError('Operation state changed.',409);
        op.journal.push({stage:op.stage,outcome:'completed',at:this.now()});
        if(op.stage==='register'){
          // Atomic project + component + provenance. Owner label is NOT a team authorization grant.
          this.db.prepare('INSERT INTO projects(id,name) VALUES (?,?)').run(op.input.id,op.input.name);
          this.db.prepare('INSERT INTO catalog_components(project_id,id,name,kind,owner,documentation) VALUES (?,?,?,?,?,?)')
            .run(op.input.id,op.input.id,op.input.id,'app',op.input.id,op.repository!.url);
          this.db.prepare('INSERT INTO project_provisioning_bindings VALUES (?,?,?,?,?,?,?,?)')
            .run(op.input.id,op.repository!.id,op.repository!.url,op.commit!,op.input.category,op.input.foundation,op.sourceCommit,op.digest);
          op.state='succeeded';
          this.db.prepare("UPDATE project_provisioning_live SET files='[]' WHERE id=?").run(id);
        }else{op.stage=stages[stages.indexOf(op.stage)+1];op.state='queued';}
        this.save(op);return op;
      });
    }catch(cause){
      return this.tx(()=>{
        // Even a denied or conflict response can follow an earlier write within a stage.
        op.state='reconciliation_required';
        op.reason=cause instanceof ScmFailure?cause.message:'Provisioning step could not be completed safely.';
        op.journal.push({stage:op.stage,outcome:'uncertain',at:this.now()});this.save(op);return op;
      });
    }
  }
}
