import { createPublicKey, verify } from 'node:crypto';
import { repositoryProposal, type RepositoryBinding } from '../release-policy.js';
import { InputError } from './input.js';

export interface ReleaseRepositoryHost {
  resolve(project: string, component: string, commit: string): Promise<RepositoryBinding>;
  verify(statement: string, keyId: string, signature: string): boolean;
}
type Binding = RepositoryBinding & { project: string; component: string };

/** Only host-configured identities can be requested; no client repository URLs or credentials. */
export function createReleaseRepositoryHost(
  bindings: readonly Binding[], token: string, keys: Readonly<Record<string,string>> = {},
  send: typeof fetch = fetch,
): ReleaseRepositoryHost {
  if (!Array.isArray(bindings) || bindings.length > 500 || !token || /\s/.test(token))
    throw Error('Invalid release repository configuration.');
  const registry = new Map<string,RepositoryBinding>();
  for (const b of bindings) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(b.project) || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(b.component))
      throw Error('Invalid release repository binding.');
    repositoryProposal(b,'a'.repeat(40),'host');
    const k = JSON.stringify([b.project,b.component]);
    if (registry.has(k)) throw Error('Duplicate release repository binding.');
    registry.set(k,{id:b.id,name:b.name});
  }
  const trusted = new Map(Object.entries(keys).map(([id,pem]) => {
    const key = createPublicKey(pem);
    if (!/^[A-Za-z0-9_.-]{1,80}$/.test(id) || key.asymmetricKeyType !== 'ed25519') throw Error('Invalid release signing key.');
    return [id,key] as const;
  }));
  async function read(path: string) {
    const response = await send('https://api.github.com'+path,{
      headers:{authorization:'Bearer '+token,accept:'application/vnd.github+json','x-github-api-version':'2022-11-28'},
      redirect:'error',signal:AbortSignal.timeout(5000),
    });
    if (!response.ok || !response.body) { await response.body?.cancel(); throw Error('Repository metadata unavailable.'); }
    const reader=response.body.getReader();
    const chunks:Uint8Array[]=[];let length=0;
    try {
      for (;;) {
        const part=await reader.read();
        if(part.done)break;
        length+=part.value.byteLength;
        if(length>1024*1024){await reader.cancel();throw Error('Repository response exceeds limit.');}
        chunks.push(part.value);
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string,unknown>;
    } finally {reader.releaseLock();}
  }
  return {
    async resolve(project,component,commit) {
      const b=registry.get(JSON.stringify([project,component]));
      if(!b || !/^[a-f0-9]{40}$/.test(commit)) throw new InputError('Repository is not configured for this component or commit is invalid.',409);
      try {
        const repo=await read('/repositories/'+b.id);
        if(String(repo.id)!==b.id || repo.full_name!==b.name)throw Error('Repository identity changed.');
        const result=await read('/repos/'+b.name+'/commits/'+commit);
        if(result.sha!==commit)throw Error('Commit mismatch.');
        return {...b};
      } catch {throw new InputError('Configured repository or exact commit could not be verified.',502);}
    },
    verify(statement,keyId,signature) {
      const key=trusted.get(keyId);
      if(!key || typeof signature!=='string' || !/^[A-Za-z0-9+/]{86}==$/.test(signature)) return false;
      try{return verify(null,Buffer.from(statement),key,Buffer.from(signature,'base64'));}
      catch{return false;}
    },
  };
}
export function configuredReleaseRepositoryHost() {
  const bindings=process.env.SAPLINGS_CONSOLE_RELEASE_REPOSITORIES;
  if(!bindings)return undefined;
  return createReleaseRepositoryHost(JSON.parse(bindings),process.env.SAPLINGS_CONSOLE_RELEASE_GITHUB_TOKEN??'',
    JSON.parse(process.env.SAPLINGS_CONSOLE_RELEASE_SIGNING_KEYS??'{}'));
}
