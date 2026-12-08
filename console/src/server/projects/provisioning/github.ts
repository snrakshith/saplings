import { createSign, createHash } from 'node:crypto';
import type { GeneratedFile } from '@saplings/mcp';
import type { ProvisioningInput, RepositoryReceipt } from '../../../project-provisioning.js';

export interface ScmProvider {
  create(input: ProvisioningInput, operation: string): Promise<RepositoryReceipt>;
  publish(input: ProvisioningInput, receipt: RepositoryReceipt, files: GeneratedFile[]): Promise<string>;
  verify(input: ProvisioningInput, receipt: RepositoryReceipt, commit: string, files: GeneratedFile[]): Promise<void>;
  govern(input: ProvisioningInput, receipt: RepositoryReceipt): Promise<void>;
  verifyPolicy(input: ProvisioningInput, receipt: RepositoryReceipt): Promise<void>;
}

export class ScmFailure extends Error {
  constructor(readonly outcome: 'conflict' | 'unknown' | 'denied' | 'rate_limited', message: string) {
    super(message);
  }
}
type Json = Record<string, unknown>;
const sha = (v: unknown): string => {
  if (typeof v !== 'string' || !/^[a-f0-9]{40}$/.test(v)) throw new ScmFailure('unknown', 'Invalid Git object receipt.');
  return v;
};
const object = (v: unknown): Json => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new ScmFailure('unknown', 'Invalid GitHub receipt.');
  return v as Json;
};
const encode = (s: string) => encodeURIComponent(s);
export function gitBlobHash(content: string) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
}
type Config = { appId: string; privateKey: string; installations: Record<string, string> };

export function githubProvisioning(config: Config, send: typeof fetch = fetch, now = Date.now): ScmProvider {
  if (!/^\d{1,20}$/.test(config.appId) || !config.privateKey ||
      !Object.keys(config.installations).length ||
      Object.entries(config.installations).some(([owner, id]) => !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/.test(owner) || !/^\d{1,20}$/.test(id)))
    throw Error('Invalid GitHub App provisioning configuration.');
  const installations = new Map(Object.entries(config.installations));
  function jwt() {
    const base = (value: Json) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const iat = Math.floor(now()/1000) - 30;
    const payload = base({alg:'RS256',typ:'JWT'}) + '.' + base({iat,exp:iat+540,iss:config.appId});
    return payload + '.' + createSign('RSA-SHA256').update(payload).sign(config.privateKey).toString('base64url');
  }
  async function request(token: string, method: string, path: string, body?: unknown, absent = false): Promise<Json | null> {
    try {
      const response = await send('https://api.github.com' + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { authorization:'Bearer ' + token, accept:'application/vnd.github+json',
          'x-github-api-version':'2022-11-28', ...(body === undefined ? {} : {'content-type':'application/json'}) },
        ...(body === undefined ? {} : {body: JSON.stringify(body)}),
      });
      if (response.status === 404 && absent) {await response.body?.cancel();return null;}
      if (!response.ok) {
        await response.body?.cancel();
        throw new ScmFailure(response.status===429||(response.status===403&&response.headers.get('x-ratelimit-remaining')==='0')?'rate_limited':response.status === 401 || response.status === 403 ? 'denied' : 'unknown', 'GitHub request rejected or unavailable.');
      }
      if (response.status === 204) return {};
      const reader = response.body?.getReader();
      if (!reader) throw new ScmFailure('unknown','Missing GitHub response.');
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > 4*1024*1024) throw new ScmFailure('unknown','GitHub response exceeds limit.');
          chunks.push(part.value);
        }
        return object(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } finally {
        await reader.cancel().catch(()=>undefined);
      }
    } catch (cause) {
      if (cause instanceof ScmFailure) throw cause;
      throw new ScmFailure('unknown','GitHub outcome could not be established.');
    }
  }
  async function token(owner: string) {
    const installation = installations.get(owner);
    if (!installation) throw new ScmFailure('denied','Organization installation is not configured.');
    const appToken = jwt();
    const details = await request(appToken,'GET','/app/installations/'+installation);
    const account = object(details?.account);
    if (account.type !== 'Organization' || String(account.login).toLowerCase() !== owner ||
        details?.repository_selection !== 'all' || details?.suspended_at)
      throw new ScmFailure('denied','GitHub App must be installed on the approved organization with all-repository access.');
    const permissions = object(details.permissions);
    if (permissions.administration !== 'write' || permissions.contents !== 'write' || permissions.workflows !== 'write')
      throw new ScmFailure('denied','GitHub App permissions are insufficient.');
    const issued = await request(appToken,'POST','/app/installations/'+installation+'/access_tokens',
      {permissions:{administration:'write',contents:'write',workflows:'write'}});
    if (typeof issued?.token !== 'string' || !issued.token) throw new ScmFailure('unknown','Installation token unavailable.');
    return issued.token;
  }
  const path = (input: ProvisioningInput) => '/repos/'+encode(input.owner)+'/'+encode(input.repository);
  function identity(input: ProvisioningInput, v: Json | null, expected?: RepositoryReceipt): RepositoryReceipt {
    if (!v || typeof v.id !== 'number' || !Number.isSafeInteger(v.id) || v.id < 1 ||
        String(v.full_name).toLowerCase() !== input.owner+'/'+input.repository ||
        v.private !== true || v.visibility !== 'private' || v.fork !== false ||
        typeof v.default_branch !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(v.default_branch))
      throw new ScmFailure('unknown','Repository identity or visibility is not verified.');
    const receipt = {id:String(v.id),url:'https://github.com/'+input.owner+'/'+input.repository,branch:v.default_branch};
    if (expected && (expected.id !== receipt.id || expected.branch !== receipt.branch))
      throw new ScmFailure('unknown','Repository identity changed.');
    return receipt;
  }
  async function inspect(input: ProvisioningInput, t: string, expected: RepositoryReceipt) {
    identity(input,await request(t,'GET',path(input)),expected);
  }
  async function tip(input: ProvisioningInput, t: string, receipt: RepositoryReceipt) {
    const ref = await request(t,'GET',path(input)+'/git/ref/heads/'+encode(receipt.branch));
    return sha(object(ref?.object).sha);
  }
  async function verifyProtection(input: ProvisioningInput, t: string, receipt: RepositoryReceipt) {
    const v = await request(t,'GET',path(input)+'/branches/'+encode(receipt.branch)+'/protection');
    const reviews = object(v?.required_pull_request_reviews);
    if (object(v?.enforce_admins).enabled!==true ||
        reviews.required_approving_review_count!==1 || reviews.dismiss_stale_reviews!==true ||
        object(v?.allow_force_pushes).enabled!==false || object(v?.allow_deletions).enabled!==false)
      throw new ScmFailure('unknown','Branch policy could not be verified.');
  }
  return {
    async create(input, operation) {
      const t = await token(input.owner);
      // A hidden 404 is not evidence that the name is available; POST must never adopt an existing repository.
      if (await request(t,'GET',path(input),undefined,true))
        throw new ScmFailure('conflict','Repository already exists; adoption is prohibited.');
      const v = await request(t,'POST','/orgs/'+encode(input.owner)+'/repos',
        {name:input.repository,description:'Saplings provisioning '+operation,private:true,auto_init:true,has_issues:true});
      return identity(input,v);
    },
    async publish(input, receipt, files) {
      const t = await token(input.owner);
      await inspect(input,t,receipt);
      const parent = await tip(input,t,receipt);
      const initial = await request(t,'GET',path(input)+'/git/commits/'+parent);
      if (!Array.isArray(initial?.parents) || initial.parents.length !== 0)
        throw new ScmFailure('conflict','Repository already contains additional history.');
      const initialTree = await request(t,'GET',path(input)+'/git/trees/'+sha(object(initial.tree).sha)+'?recursive=1');
      if (initialTree?.truncated !== false || !Array.isArray(initialTree.tree) || initialTree.tree.length !== 1 ||
          object(initialTree.tree[0]).path !== 'README.md')
        throw new ScmFailure('conflict','Repository initialization tree is unexpected.');
      // No base_tree: the generated tree replaces the initialization README completely.
      const tree = await request(t,'POST',path(input)+'/git/trees',{tree:files.map(f=>({path:f.path,mode:'100644',type:'blob',content:f.content}))});
      const commit = await request(t,'POST',path(input)+'/git/commits',{message:'Initialize from reviewed Saplings application',tree:sha(tree?.sha),parents:[parent]});
      const commitSha = sha(commit?.sha);
      if (await tip(input,t,receipt) !== parent) throw new ScmFailure('conflict','Branch changed during publication.');
      const ref = await request(t,'PATCH',path(input)+'/git/refs/heads/'+encode(receipt.branch),{sha:commitSha,force:false});
      if (sha(object(ref?.object).sha) !== commitSha) throw new ScmFailure('unknown','Published commit not confirmed.');
      return commitSha;
    },
    async verify(input, receipt, commit, files) {
      const t = await token(input.owner);
      await inspect(input,t,receipt);
      if (await tip(input,t,receipt) !== sha(commit)) throw new ScmFailure('conflict','Remote branch differs from reviewed commit.');
      const c = await request(t,'GET',path(input)+'/git/commits/'+commit);
      const tree = await request(t,'GET',path(input)+'/git/trees/'+sha(object(c?.tree).sha)+'?recursive=1');
      if (tree?.truncated !== false || !Array.isArray(tree.tree)) throw new ScmFailure('unknown','Remote tree is incomplete.');
      const leaves = tree.tree.map(object).filter(f=>f.type!=='tree');
      const expected = new Map(files.map(f=>[f.path,gitBlobHash(f.content)]));
      if (leaves.length!==expected.size || new Set(leaves.map(f=>f.path)).size!==expected.size ||
          leaves.some(f=>typeof f.path!=='string'||f.type!=='blob'||f.mode!=='100644'||expected.get(f.path)!==f.sha))
        throw new ScmFailure('conflict','Remote source tree differs from reviewed bytes.');
    },
    async govern(input, receipt) {
      const t = await token(input.owner);
      await inspect(input,t,receipt);
      const protection = path(input)+'/branches/'+encode(receipt.branch)+'/protection';
      await request(t,'PUT',protection,{required_status_checks:null,enforce_admins:true,
        required_pull_request_reviews:{required_approving_review_count:1,dismiss_stale_reviews:true},
        restrictions:null,allow_force_pushes:false,allow_deletions:false});
      await verifyProtection(input,t,receipt);
    },
    async verifyPolicy(input, receipt) {
      const t = await token(input.owner);
      await inspect(input,t,receipt);
      await verifyProtection(input,t,receipt);
    },
  };
}
