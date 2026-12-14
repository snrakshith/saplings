import type { StorageAdapter } from '@saplings/sdk';
import type { WebsiteScope, WebsiteRelease, WebsiteBuildStage, WebsiteBuildDiagnosticCode } from '../../shared/website-delivery.js';
import {WebsiteBuildFailure} from './build-diagnostics.js';
import {artifactNamespace,bindArtifactWriter} from './artifact-storage.js';
import { artifactManifest, sha256 } from './website-plan.js';
import type { WebsiteStore } from './website-store.js';
import type { PostgresWebsiteRepository } from '../persistence/postgres/postgres-website-repository.js';
type WebsiteWorkerRepository = Pick<WebsiteStore | PostgresWebsiteRepository,'claim'|'heartbeat'|'finish'|'fail'|'recordBuildStage'|'recordBuildDiagnostic'>;

/** A trusted host supplies an isolated runner, never a shell executor in the HTTP process.
 * The runner is responsible for repository authorization, exact checkout and sandbox policy. */
export interface StaticBuildRunner {
  build(input: { scope: WebsiteScope; release: WebsiteRelease; signal: AbortSignal; report?:(code:WebsiteBuildDiagnosticCode)=>Promise<void> }): Promise<{
    checkedOutCommit: string;
    files: { path: string; data: Uint8Array }[];
  }>;
}
type ArtifactStorage = Pick<StorageAdapter, 'put' | 'get'>;

/** Publish verified immutable attempt artifacts with the existing Saplings storage contract.
 * Separate attempts cannot overwrite another attempt's objects. Read-back proves bytes, not public routing. */
export async function publishStaticArtifacts(
  storage: ArtifactStorage, scope: WebsiteScope, release: WebsiteRelease, attempt: string,
  source: { path: string; data: Uint8Array }[], alive: () => boolean,
) {
  if (!/^[a-f0-9-]{36}$/.test(attempt) || !/^[a-f0-9-]{36}$/.test(release.id) ||
      !Array.isArray(source) || !source.length || source.length > 10000)
    throw Error('Invalid artifact receipt.');
  let size = 0;
  for (const file of source) {
    if (!(file.data instanceof Uint8Array) || file.data.byteLength > 10 * 1024 * 1024)
      throw Error('Artifact file exceeds bounded storage read-back limit.');
    size += file.data.byteLength;
    if (size > 512 * 1024 * 1024) throw Error('Artifact exceeds size limit.');
  }
  const manifest = artifactManifest(source.map(file => ({
    path: file.path, bytes: file.data.byteLength, sha256: sha256(file.data),
  })));
  const namespace = artifactNamespace(scope);
  storage=bindArtifactWriter(storage,scope);
  const prefix = 'flow/' + release.id + '/' + attempt + '/' + manifest.digest + '/';
  const byPath = new Map(source.map(file => [file.path,file.data]));
  for (const file of manifest.files) {
    if (!alive()) throw Error('Worker lease lost.');
    const data = byPath.get(file.path)!;
    const key = prefix + file.path;
    const receipt = await storage.put(namespace,key,data,{sha256:file.sha256});
    if (!alive() || receipt.key !== key || receipt.size !== file.bytes) throw Error('Invalid artifact storage receipt.');
    const stored = await storage.get(namespace,key,receipt.version);
    if (!alive() || !stored || sha256(stored.data) !== file.sha256 || stored.data.byteLength !== file.bytes)
      throw Error('Artifact storage read-back mismatch.');
  }
  return {manifest, namespace, prefix};
}

/** Bounded single-job worker primitive. No implicit worker startup; caller must supply an isolated runner and trusted storage.
 * In-flight runner cancellation is cooperative and cannot substitute for sandbox fencing. */
export async function runWebsiteJob(store: WebsiteWorkerRepository, scope: WebsiteScope, runner: StaticBuildRunner, storage: ArtifactStorage,stop?:AbortSignal) {
  if(stop?.aborted)return null;
  const claim = await store.claim(scope);
  if (!claim) return null;
  const {release,token} = claim;
  const controller = new AbortController();
  const abort=()=>controller.abort();
  stop?.addEventListener('abort',abort,{once:true});if(stop?.aborted)abort();
  let fenced = false,beating=false;
  let failure:WebsiteBuildDiagnosticCode='runner-failed';
  const report=async(code:WebsiteBuildDiagnosticCode)=>{await store.recordBuildDiagnostic(scope,release.id,token,code);};
  const stage=(value:WebsiteBuildStage)=>store.recordBuildStage(scope,release.id,token,value);
  const alive = () => !controller.signal.aborted && !fenced;
  const tick = setInterval(async () => {
    if(beating||controller.signal.aborted)return;beating=true;
    try { if (!await store.heartbeat(scope,release.id,token)) throw Error('Lease lost'); }
    catch { fenced=true; controller.abort(); }finally{beating=false;}
  },15000);
  const timeout = setTimeout(()=>controller.abort(),15*60*1000);
  try {
    // Static output is public. Do not inject secrets into it; reference resolution requires a separately qualified runner.
    if (Object.keys(release.plan.secrets).length) throw Error('Static secret injection is disabled.');
    if(!alive())throw Error('Cancelled.');await stage('build-started');
    const result = await runner.build({scope,release,signal:controller.signal,report});
    if (!alive() || result.checkedOutCommit !== release.plan.commit) throw Error('Unverified build commit.');
    if(!await store.heartbeat(scope,release.id,token)||!alive())throw Error('Lease lost.');
    await stage('build-completed');failure='upload-failed';await stage('upload-started');
    const published = await publishStaticArtifacts(storage,scope,release,token,result.files,alive);
    if (!alive() || !await store.heartbeat(scope,release.id,token)) throw Error('Lease lost.');
    await stage('upload-verified');failure='settlement-failed';
    const settled = await store.finish(scope,release.id,token,published.manifest.files,published.prefix);
    return {release:settled, artifact:published};
  } catch(error) {
    // Never persist raw runner output, provider errors or credentials. Stale workers cannot settle a newer lease.
    if (!fenced) { try { await report(controller.signal.aborted?'cancelled':error instanceof WebsiteBuildFailure?error.code:failure); }catch{/* lease lost */} try { await stage('attempt-failed'); }catch{/* lease lost */} try { await store.fail(scope,release.id,token); } catch { /* expired/fenced */ } }
    throw Error('Website job failed or was fenced.');
  } finally { clearInterval(tick); clearTimeout(timeout); stop?.removeEventListener('abort',abort); controller.abort(); }
}
