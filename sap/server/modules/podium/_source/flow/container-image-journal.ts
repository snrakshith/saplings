import type {DatabaseSync} from 'node:sqlite';
import type {RuntimeScope} from '../../shared/runtime-operations.js';
import {imageScopeKey,validateImageBuild,validImageRepository,verifyImageReceipt,type ImageBuildInput,type ImageBuildHost,type ImagePublication,type ImageReceipt} from './container-image.js';
const schema=`
CREATE TABLE IF NOT EXISTS podium_container_publications(
 project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL CHECK(environment IN ('development','staging','production','test')),
 build_id TEXT NOT NULL,repository TEXT NOT NULL,source_commit TEXT NOT NULL,dockerfile TEXT NOT NULL,image TEXT NOT NULL,builder_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('claimed','submitted','unknown','verified')),
 receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),issued_at INTEGER,
 PRIMARY KEY(project_id,tenant_id,environment,build_id),
 FOREIGN KEY(project_id,tenant_id) REFERENCES tenants(project_id,id),
 CHECK((state='verified' AND receipt IS NOT NULL AND issued_at IS NOT NULL) OR (state<>'verified' AND receipt IS NULL AND issued_at IS NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS podium_container_image_lookup ON podium_container_publications(project_id,tenant_id,environment,image,state,issued_at DESC,build_id);
CREATE TRIGGER IF NOT EXISTS podium_container_publication_identity BEFORE UPDATE OF project_id,tenant_id,environment,build_id,repository,source_commit,dockerfile,image,builder_id ON podium_container_publications
BEGIN SELECT RAISE(ABORT,'Publication identity is immutable'); END;
CREATE TRIGGER IF NOT EXISTS podium_container_publication_verified BEFORE UPDATE ON podium_container_publications
WHEN OLD.state='verified' BEGIN SELECT RAISE(ABORT,'Verified receipt is immutable'); END;
`;
const where='project_id=? AND tenant_id=? AND environment=? AND build_id=?';
const scopeKeys=(s:RuntimeScope)=>[s.projectId,s.tenantId,s.environment] as const;
const keys=(i:ImageBuildInput)=>[...scopeKeys(i.scope),i.buildId] as const;
const identity=(i:ImageBuildInput,p:ImagePublication)=>[i.repository,i.commit,i.dockerfile,p.image,p.builderId] as const;
function validPublication(p:ImagePublication){
 const [repo,digest,...rest]=p.image.split('@sha256:');
 return rest.length===0&&!!repo&&validImageRepository(repo)&&/^[a-f0-9]{64}$/.test(digest??'')&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(p.builderId);
}
/** Host-owned SQLite journal on the same authoritative Podium database.
 * A claim is irrevocable across restarts. No automatic re-dispatch or deletion of uncertain claims. */
export class SqliteContainerImageJournal{
 constructor(private readonly db:DatabaseSync){db.exec('PRAGMA foreign_keys=ON');db.exec(schema);}
 claim(raw:ImageBuildInput,p:ImagePublication){
  const i=validateImageBuild(raw);
  if(raw.signal.aborted||raw.repository!==i.repository||!validPublication(p))return false;
  return this.db.prepare("INSERT INTO podium_container_publications(project_id,tenant_id,environment,build_id,repository,source_commit,dockerfile,image,builder_id,state) VALUES(?,?,?,?,?,?,?,?,?,'claimed') ON CONFLICT DO NOTHING").run(...scopeKeys(i.scope),i.buildId,...identity(raw,p)).changes===1;
 }
 settle(i:ImageBuildInput,p:ImagePublication,state:'submitted'|'unknown'){
  return this.db.prepare("UPDATE podium_container_publications SET state=? WHERE "+where+" AND repository=? AND source_commit=? AND dockerfile=? AND image=? AND builder_id=? AND state='claimed'").run(state,...keys(i),...identity(i,p)).changes===1;
 }
 save(i:ImageBuildInput,receipt:ImageReceipt,publicKey:string,now=Date.now()){
  const p={image:receipt.image,builderId:receipt.evidence.builderId};
  if(i.signal.aborted||!validPublication(p)||!verifyImageReceipt(receipt,{scope:i.scope,image:p.image,builderId:p.builderId,sourceRepository:i.repository,commit:i.commit,buildId:i.buildId},publicKey,now))throw Error('Invalid signed publication receipt.');
  const e=receipt.evidence;
  const clean:ImageReceipt={repository:receipt.repository,image:receipt.image,signature:receipt.signature,evidence:{scope:{projectId:e.scope.projectId,tenantId:e.scope.tenantId,environment:e.scope.environment},operationId:e.operationId,sourceCommit:e.sourceCommit,artifactDigest:e.artifactDigest,builderId:e.builderId,issuedAt:e.issuedAt}};
  if(this.db.prepare("UPDATE podium_container_publications SET state='verified',receipt=?,issued_at=? WHERE "+where+" AND repository=? AND source_commit=? AND dockerfile=? AND image=? AND builder_id=? AND state='submitted'").run(JSON.stringify(clean),e.issuedAt,...keys(i),...identity(i,p)).changes!==1)throw Error('Publication receipt settlement denied.');
 }
 resolve(scope:RuntimeScope,image:string):ImageReceipt|null{
  const row=this.db.prepare("SELECT receipt FROM podium_container_publications WHERE project_id=? AND tenant_id=? AND environment=? AND image=? AND state='verified' ORDER BY issued_at DESC,build_id DESC LIMIT 1").get(...scopeKeys(scope),image);
  return row?JSON.parse(String(row.receipt)) as ImageReceipt:null;
 }
 state(scope:RuntimeScope,buildId:string){
  return this.db.prepare('SELECT state FROM podium_container_publications WHERE '+where).get(...scopeKeys(scope),buildId)?.state??null;
 }
}
/** Composes the existing image pipeline with durable publication and receipt storage.
 * Registry-side immutable tags remain mandatory, including across separate hosts. */
export function journaledImageBuildHost(host:Omit<ImageBuildHost,'dispatch'|'save'>,journal:SqliteContainerImageJournal,now=Date.now){
 const bindings=structuredClone(host.bindings);
 const find=(scope:RuntimeScope,repository:string,image:string,builderId:string)=>bindings.find(b=>imageScopeKey(b.scope)===imageScopeKey(scope)&&b.sourceRepository===repository&&image.startsWith(b.destinationRepository+'@sha256:')&&b.builderId===builderId);
 const buildHost:ImageBuildHost={...host,bindings,
  async dispatch(i,write,p){
   if(!find(i.scope,i.repository,p.image,p.builderId)||i.signal.aborted||!await host.authorize(i)||i.signal.aborted)return 'rejected-before-write';
   if(!journal.claim(i,p))return 'unknown';
   try{
    if(i.signal.aborted||!await host.authorize(i)||i.signal.aborted)throw Error('Publication authorization changed.');
    await write();
    if(i.signal.aborted)throw Error('Publication cancelled.');
    return journal.settle(i,p,'submitted')?'submitted':'unknown';
   }catch{
    try{journal.settle(i,p,'unknown');}catch{/* durable claim still blocks retry */}
    return 'unknown';
   }
  },
  async save(i,receipt){
   const binding=find(i.scope,i.repository,receipt.image,receipt.evidence.builderId);
   if(!binding||i.signal.aborted||!await host.authorize(i)||i.signal.aborted)throw Error('Publication settlement denied.');
   journal.save(i,receipt,binding.publicKey,now());
  }
 };
 const images={
  async resolve(scope:RuntimeScope,image:string){
   const receipt=journal.resolve(scope,image);if(!receipt)return null;
   const b=find(scope,receipt.repository,image,receipt.evidence.builderId);
   return b?{receipt,publicKey:b.publicKey,builderId:b.builderId}:null;
  },
  observe:(image:string,signal:AbortSignal)=>host.registry.observe(image,signal)
 };
 return {host:buildHost,images};
}
