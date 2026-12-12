import type {StorageAdapter} from '@saplings/sdk';
import type {WebsiteScope,WebsiteRelease} from '../../shared/website-delivery.js';
import {artifactNamespace,bindArtifactReader} from './artifact-storage.js';
import {artifactManifest,sha256} from './website-plan.js';

/** Host-only health probe of the current immutable storage keys. This does not prove DNS/TLS/CDN availability.
 * Files are checked serially with per-file size bounds; the caller controls the cancellation budget. No URL or storage key is user-supplied. */
export async function verifyWebsiteArtifact(storage:Pick<StorageAdapter,'get'>,scope:WebsiteScope,release:WebsiteRelease,signal:AbortSignal){
 if(release.status!=='ready'||!release.manifest||!release.artifactPrefix)return {status:'unavailable' as const,checked:0};
 let checked=0;
 try{
  const manifest=artifactManifest(release.manifest.files);
  const prefix=release.artifactPrefix,parts=prefix.split('/');
  if(manifest.digest!==release.manifest.digest||parts.length!==5||parts[0]!=='flow'||parts[1]!==release.id||! /^[a-f0-9-]{36}$/.test(parts[2]??'')||parts[3]!==manifest.digest||parts[4]!=='')return {status:'mismatch' as const,checked};
  const namespace=artifactNamespace(scope);storage=bindArtifactReader(storage,[scope]);
  for(const file of manifest.files){
   if(signal.aborted||file.bytes>10*1024*1024)return {status:'unavailable' as const,checked};
   const stored=await storage.get(namespace,prefix+file.path);
   if(signal.aborted)return {status:'unavailable' as const,checked};
   if(!stored||stored.data.byteLength!==file.bytes||sha256(stored.data)!==file.sha256)return {status:'mismatch' as const,checked};
   checked++;
  }
  return {status:'verified' as const,checked};
 }catch{return {status:'unavailable' as const,checked};}
}
