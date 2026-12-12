import { codeownerBlockers } from './qualification.js';
import {
  projectLicense,
  type CatalogRepositoryEvidence,
} from '../../catalog/catalog-repository-evidence.js';
import { createSign, createHash } from 'node:crypto';
import type { GeneratedFile } from '@saplings/mcp';
import type {
  ProvisioningInput,
  RepositoryReceipt,
  CiEvidence,
  ProviderReadiness,
} from '../../../project-provisioning.js';

export interface ScmProvider {
  create(
    input: ProvisioningInput,
    operation: string,
    checkpoint?: (receipt: RepositoryReceipt) => void,
  ): Promise<RepositoryReceipt>;
  publish(
    input: ProvisioningInput,
    receipt: RepositoryReceipt,
    files: GeneratedFile[],
    checkpoint?: (commit: string) => void,
  ): Promise<string>;
  sourceBlockers?(files: GeneratedFile[]): string[];
  qualificationBlockers?(category: ProvisioningInput['category'], snapshotDigest: string): string[];
  repositoryEvidence?(
    input: ProvisioningInput,
    receipt: RepositoryReceipt,
    commit: string,
  ): Promise<CatalogRepositoryEvidence>;
  inspect?(input: ProvisioningInput, receipt: RepositoryReceipt): Promise<void>;
  readiness?(owner: string): Promise<ProviderReadiness>;
  availability?(input: ProvisioningInput): Promise<'exists' | 'unconfirmed' | 'unknown'>;
  verify(
    input: ProvisioningInput,
    receipt: RepositoryReceipt,
    commit: string,
    files: GeneratedFile[],
  ): Promise<void>;
  govern(input: ProvisioningInput, receipt: RepositoryReceipt): Promise<void>;
  verifyPolicy(input: ProvisioningInput, receipt: RepositoryReceipt): Promise<void>;
  ciEvidence?(
    input: ProvisioningInput,
    receipt: RepositoryReceipt,
    commit: string,
  ): Promise<CiEvidence>;
}

export class ScmFailure extends Error {
  constructor(
    readonly outcome: 'conflict' | 'unknown' | 'denied' | 'rate_limited',
    message: string,
    readonly retryAfterMs = 0,
  ) {
    super(message);
  }
}
type Json = Record<string, unknown>;
const sha = (v: unknown): string => {
  if (typeof v !== 'string' || !/^[a-f0-9]{40}$/.test(v))
    throw new ScmFailure('unknown', 'Invalid Git object receipt.');
  return v;
};
const object = (v: unknown): Json => {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw new ScmFailure('unknown', 'Invalid GitHub receipt.');
  return v as Json;
};
const encode = (s: string) => encodeURIComponent(s);
export function gitBlobHash(content: string) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1')
    .update('blob ' + bytes.length + '\0')
    .update(bytes)
    .digest('hex');
}
type Config = {
  appId: string;
  privateKey: string;
  installations: Record<string, string>;
  teams?: Record<string, string>;
  requiredChecks?: string[];
  actionsEvidence?: boolean;
  metadata?: boolean;
  requireCodeowners?: boolean;
  qualificationBlockers?: ScmProvider['qualificationBlockers'];
};

export function githubProvisioning(
  config: Config,
  send: typeof fetch = fetch,
  now = Date.now,
): ScmProvider {
  if (
    !/^\d{1,20}$/.test(config.appId) ||
    !config.privateKey ||
    !Object.keys(config.installations).length ||
    Object.entries(config.installations).some(
      ([owner, id]) =>
        !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/.test(owner) || !/^\d{1,20}$/.test(id),
    )
  )
    throw Error('Invalid GitHub App provisioning configuration.');
  const installations = new Map(Object.entries(config.installations));
  const tokens = new Map<string, { value: string; expires: number }>();
  const teams = new Map(Object.entries(config.teams ?? {}));
  const checks = [...new Set(config.requiredChecks ?? [])].sort();
  if (
    [...teams].some(
      ([owner, team]) => !installations.has(owner) || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(team),
    ) ||
    checks.length > 32 ||
    checks.some(
      (c) => typeof c !== 'string' || !c.trim() || c.length > 100 || /[\x00-\x1f\x7f]/.test(c),
    )
  )
    throw Error('Invalid repository policy configuration.');
  function jwt() {
    const base = (value: Json) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const iat = Math.floor(now() / 1000) - 30;
    const payload =
      base({ alg: 'RS256', typ: 'JWT' }) + '.' + base({ iat, exp: iat + 540, iss: config.appId });
    return (
      payload +
      '.' +
      createSign('RSA-SHA256').update(payload).sign(config.privateKey).toString('base64url')
    );
  }
  async function request(
    token: string,
    method: string,
    path: string,
    body?: unknown,
    absent = false,
  ): Promise<Json | null> {
    try {
      const response = await send('https://api.github.com' + path, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers: {
          authorization: 'Bearer ' + token,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (response.status === 404 && absent) {
        await response.body?.cancel();
        return null;
      }
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 401 || response.status === 403)
          for (const [owner, entry] of tokens) if (entry.value === token) tokens.delete(owner);
        const retrySeconds = Number(response.headers.get('retry-after') ?? 0);
        const retryDate = Date.parse(response.headers.get('retry-after') ?? '');
        const reset = Number(response.headers.get('x-ratelimit-reset') ?? 0) * 1000 - now();
        const retryMs = Math.min(
          3600000,
          Math.max(
            0,
            Number.isFinite(retrySeconds) ? retrySeconds * 1000 : 0,
            Number.isFinite(retryDate) ? retryDate - now() : 0,
            reset,
          ),
        );
        throw new ScmFailure(
          response.status === 429 ||
            (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
            ? 'rate_limited'
            : response.status === 401 || response.status === 403
              ? 'denied'
              : 'unknown',
          'GitHub request rejected or unavailable.',
          retryMs,
        );
      }
      if (response.status === 204) return {};
      const reader = response.body?.getReader();
      if (!reader) throw new ScmFailure('unknown', 'Missing GitHub response.');
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > 4 * 1024 * 1024)
            throw new ScmFailure('unknown', 'GitHub response exceeds limit.');
          chunks.push(part.value);
        }
        return object(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } finally {
        await reader.cancel().catch(() => undefined);
      }
    } catch (cause) {
      if (cause instanceof ScmFailure) throw cause;
      throw new ScmFailure('unknown', 'GitHub outcome could not be established.');
    }
  }
  async function installationAccess(owner: string) {
    const installation = installations.get(owner);
    if (!installation)
      throw new ScmFailure('denied', 'Organization installation is not configured.');
    const appToken = jwt();
    const details = await request(appToken, 'GET', '/app/installations/' + installation);
    const account = object(details?.account);
    if (
      account.type !== 'Organization' ||
      String(account.login).toLowerCase() !== owner ||
      details?.repository_selection !== 'all' ||
      details?.suspended_at
    )
      throw new ScmFailure(
        'denied',
        'GitHub App must be installed on the approved organization with all-repository access.',
      );
    const permissions = object(details.permissions);
    if (
      permissions.administration !== 'write' ||
      permissions.contents !== 'write' ||
      permissions.workflows !== 'write'
    )
      throw new ScmFailure('denied', 'GitHub App permissions are insufficient.');
    if (teams.has(owner) && !['read', 'write'].includes(String(permissions.members)))
      throw new ScmFailure('denied', 'Organization members read permission required.');
    if (config.actionsEvidence && !['read', 'write'].includes(String(permissions.actions)))
      throw new ScmFailure('denied', 'Actions read permission required.');
    return { installation, appToken };
  }
  async function token(owner: string) {
    // Recheck current installation and permissions even when the short-lived token is cached.
    const { installation, appToken } = await installationAccess(owner).catch((error) => {
      tokens.delete(owner);
      throw error;
    });
    const cached = tokens.get(owner);
    if (cached && cached.expires > now() + 60000) return cached.value;
    const issued = await request(
      appToken,
      'POST',
      '/app/installations/' + installation + '/access_tokens',
      {
        permissions: {
          administration: 'write',
          contents: 'write',
          workflows: 'write',
          ...(teams.has(owner) ? { members: 'read' } : {}),
          ...(config.actionsEvidence ? { actions: 'read' } : {}),
        },
      },
    );
    if (typeof issued?.token !== 'string' || !issued.token)
      throw new ScmFailure('unknown', 'Installation token unavailable.');
    const expires = typeof issued.expires_at === 'string' ? Date.parse(issued.expires_at) : NaN;
    if (Number.isFinite(expires) && expires > now() + 60000 && expires <= now() + 3700000)
      tokens.set(owner, { value: issued.token, expires });
    return issued.token;
  }
  const path = (input: ProvisioningInput) =>
    '/repos/' + encode(input.owner) + '/' + encode(input.repository);
  function identity(
    input: ProvisioningInput,
    v: Json | null,
    expected?: RepositoryReceipt,
  ): RepositoryReceipt {
    if (
      !v ||
      typeof v.id !== 'number' ||
      !Number.isSafeInteger(v.id) ||
      v.id < 1 ||
      String(v.full_name).toLowerCase() !== input.owner + '/' + input.repository ||
      v.private !== true ||
      v.visibility !== 'private' ||
      v.fork !== false ||
      typeof v.default_branch !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(v.default_branch)
    )
      throw new ScmFailure('unknown', 'Repository identity or visibility is not verified.');
    const receipt = {
      id: String(v.id),
      url: 'https://github.com/' + input.owner + '/' + input.repository,
      branch: v.default_branch,
    };
    if (expected && (expected.id !== receipt.id || expected.branch !== receipt.branch))
      throw new ScmFailure('unknown', 'Repository identity changed.');
    return receipt;
  }
  async function inspect(input: ProvisioningInput, t: string, expected: RepositoryReceipt) {
    identity(input, await request(t, 'GET', path(input)), expected);
  }
  async function tip(input: ProvisioningInput, t: string, receipt: RepositoryReceipt) {
    const ref = await request(t, 'GET', path(input) + '/git/ref/heads/' + encode(receipt.branch));
    return sha(object(ref?.object).sha);
  }
  async function verifyProtection(input: ProvisioningInput, t: string, receipt: RepositoryReceipt) {
    const v = await request(
      t,
      'GET',
      path(input) + '/branches/' + encode(receipt.branch) + '/protection',
    );
    const reviews = object(v?.required_pull_request_reviews);
    if (
      object(v?.enforce_admins).enabled !== true ||
      reviews.required_approving_review_count !== 1 ||
      reviews.dismiss_stale_reviews !== true ||
      (config.requireCodeowners === true && reviews.require_code_owner_reviews !== true) ||
      object(v?.allow_force_pushes).enabled !== false ||
      object(v?.allow_deletions).enabled !== false
    )
      throw new ScmFailure('unknown', 'Branch policy could not be verified.');
    if (config.requireCodeowners) {
      const errors = await request(
        t,
        'GET',
        path(input) + '/codeowners/errors?ref=' + encode(receipt.branch),
      );
      if (!Array.isArray(errors?.errors) || errors.errors.length)
        throw new ScmFailure('unknown', 'CODEOWNERS validation failed.');
    }
    if (checks.length) {
      const status = object(v?.required_status_checks);
      if (
        status.strict !== true ||
        !Array.isArray(status.contexts) ||
        JSON.stringify([...status.contexts].sort()) !== JSON.stringify(checks)
      )
        throw new ScmFailure('unknown', 'Required status checks could not be verified.');
    }
    if (config.metadata) {
      const repository = await request(t, 'GET', path(input));
      if (
        repository?.has_issues !== true ||
        repository?.has_wiki !== false ||
        repository?.delete_branch_on_merge !== true
      )
        throw new ScmFailure('unknown', 'Repository settings could not be verified.');
      const topics = await request(t, 'GET', path(input) + '/topics');
      if (
        !Array.isArray(topics?.names) ||
        !topics.names.includes('saplings') ||
        !topics.names.includes(input.category)
      )
        throw new ScmFailure('unknown', 'Repository topics could not be verified.');
    }
    const team = teams.get(input.owner);
    if (team) {
      const value = await request(
        t,
        'GET',
        '/orgs/' +
          encode(input.owner) +
          '/teams/' +
          encode(team) +
          '/repos/' +
          encode(input.owner) +
          '/' +
          encode(input.repository),
      );
      const permissions = object(value?.permissions);
      if (permissions.push !== true || permissions.admin === true || permissions.maintain === true)
        throw new ScmFailure('unknown', 'Repository team access differs from approved write role.');
    }
  }
  return {
    ...(config.qualificationBlockers && { qualificationBlockers: config.qualificationBlockers }),
    sourceBlockers(files) {
      return codeownerBlockers(files, config.requireCodeowners === true);
    },
    async repositoryEvidence(input, receipt, commit) {
      const t = await token(input.owner);
      await inspect(input, t, receipt);
      sha(commit);
      const resolved = await request(t, 'GET', path(input) + '/commits/' + commit);
      if (resolved?.sha !== commit)
        throw new ScmFailure('unknown', 'Repository commit could not be verified.');
      const license = await request(
        t,
        'GET',
        path(input) + '/license?ref=' + commit,
        undefined,
        true,
      );
      return {
        repositoryId: receipt.id,
        repository: input.owner + '/' + input.repository,
        commit,
        license: projectLicense(license ? object(license.license).spdx_id : null),
        observedAt: new Date(now()).toISOString(),
      };
    },
    async readiness(owner) {
      try {
        const { installation } = await installationAccess(owner);
        return {
          mode: 'live',
          owner,
          installationId: installation,
          status: 'ready',
          privateOnly: true,
          checks,
        };
      } catch (error) {
        return {
          mode: 'live',
          owner,
          status: error instanceof ScmFailure && error.outcome === 'denied' ? 'denied' : 'unknown',
          privateOnly: true,
          checks,
        };
      }
    },
    async availability(input) {
      try {
        const t = await token(input.owner);
        return (await request(t, 'GET', path(input), undefined, true)) ? 'exists' : 'unconfirmed';
      } catch {
        return 'unknown';
      }
    },
    async inspect(input, receipt) {
      await inspect(input, await token(input.owner), receipt);
    },
    async create(input, operation, checkpoint) {
      const t = await token(input.owner);
      // A hidden 404 is not evidence that the name is available; POST must never adopt an existing repository.
      if (await request(t, 'GET', path(input), undefined, true))
        throw new ScmFailure('conflict', 'Repository already exists; adoption is prohibited.');
      const v = await request(t, 'POST', '/orgs/' + encode(input.owner) + '/repos', {
        name: input.repository,
        description: 'Saplings provisioning ' + operation,
        private: true,
        auto_init: true,
        has_issues: true,
      });
      const receipt = identity(input, v);
      checkpoint?.(receipt);
      return receipt;
    },
    async publish(input, receipt, files, checkpoint) {
      const t = await token(input.owner);
      await inspect(input, t, receipt);
      const parent = await tip(input, t, receipt);
      const initial = await request(t, 'GET', path(input) + '/git/commits/' + parent);
      if (!Array.isArray(initial?.parents) || initial.parents.length !== 0)
        throw new ScmFailure('conflict', 'Repository already contains additional history.');
      const initialTree = await request(
        t,
        'GET',
        path(input) + '/git/trees/' + sha(object(initial.tree).sha) + '?recursive=1',
      );
      if (
        initialTree?.truncated !== false ||
        !Array.isArray(initialTree.tree) ||
        initialTree.tree.length !== 1 ||
        object(initialTree.tree[0]).path !== 'README.md'
      )
        throw new ScmFailure('conflict', 'Repository initialization tree is unexpected.');
      // No base_tree: the generated tree replaces the initialization README completely.
      const tree = await request(t, 'POST', path(input) + '/git/trees', {
        tree: files.map((f) => ({
          path: f.path,
          mode: '100644',
          type: 'blob',
          content: f.content,
        })),
      });
      const commit = await request(t, 'POST', path(input) + '/git/commits', {
        message: 'Initialize from reviewed Saplings application',
        tree: sha(tree?.sha),
        parents: [parent],
      });
      const commitSha = sha(commit?.sha);
      // Record the immutable intended commit before the uncertain reference mutation.
      checkpoint?.(commitSha);
      if ((await tip(input, t, receipt)) !== parent)
        throw new ScmFailure('conflict', 'Branch changed during publication.');
      const ref = await request(
        t,
        'PATCH',
        path(input) + '/git/refs/heads/' + encode(receipt.branch),
        { sha: commitSha, force: false },
      );
      if (sha(object(ref?.object).sha) !== commitSha)
        throw new ScmFailure('unknown', 'Published commit not confirmed.');
      return commitSha;
    },
    async verify(input, receipt, commit, files) {
      const t = await token(input.owner);
      await inspect(input, t, receipt);
      if ((await tip(input, t, receipt)) !== sha(commit))
        throw new ScmFailure('conflict', 'Remote branch differs from reviewed commit.');
      const c = await request(t, 'GET', path(input) + '/git/commits/' + commit);
      const tree = await request(
        t,
        'GET',
        path(input) + '/git/trees/' + sha(object(c?.tree).sha) + '?recursive=1',
      );
      if (tree?.truncated !== false || !Array.isArray(tree.tree))
        throw new ScmFailure('unknown', 'Remote tree is incomplete.');
      const leaves = tree.tree.map(object).filter((f) => f.type !== 'tree');
      const expected = new Map(files.map((f) => [f.path, gitBlobHash(f.content)]));
      if (
        leaves.length !== expected.size ||
        new Set(leaves.map((f) => f.path)).size !== expected.size ||
        leaves.some(
          (f) =>
            typeof f.path !== 'string' ||
            f.type !== 'blob' ||
            f.mode !== '100644' ||
            expected.get(f.path) !== f.sha,
        )
      )
        throw new ScmFailure('conflict', 'Remote source tree differs from reviewed bytes.');
    },
    async govern(input, receipt) {
      const t = await token(input.owner);
      await inspect(input, t, receipt);
      const protection = path(input) + '/branches/' + encode(receipt.branch) + '/protection';
      await request(t, 'PUT', protection, {
        required_status_checks: checks.length ? { strict: true, contexts: checks } : null,
        enforce_admins: true,
        required_pull_request_reviews: {
          required_approving_review_count: 1,
          dismiss_stale_reviews: true,
          ...(config.requireCodeowners ? { require_code_owner_reviews: true } : {}),
        },
        restrictions: null,
        allow_force_pushes: false,
        allow_deletions: false,
      });
      if (config.metadata) {
        await request(t, 'PATCH', path(input), {
          has_issues: true,
          has_wiki: false,
          delete_branch_on_merge: true,
        });
        await request(t, 'PUT', path(input) + '/topics', { names: ['saplings', input.category] });
      }
      const team = teams.get(input.owner);
      if (team)
        await request(
          t,
          'PUT',
          '/orgs/' +
            encode(input.owner) +
            '/teams/' +
            encode(team) +
            '/repos/' +
            encode(input.owner) +
            '/' +
            encode(input.repository),
          { permission: 'push' },
        );
      await verifyProtection(input, t, receipt);
    },
    async verifyPolicy(input, receipt) {
      const t = await token(input.owner);
      await inspect(input, t, receipt);
      await verifyProtection(input, t, receipt);
    },
    async ciEvidence(input, receipt, commit) {
      if (!config.actionsEvidence) return { mode: 'live', commit, status: 'unavailable', runs: [] };
      const t = await token(input.owner);
      await inspect(input, t, receipt);
      sha(commit);
      const value = await request(
        t,
        'GET',
        path(input) + '/actions/runs?head_sha=' + encode(commit) + '&per_page=100',
      );
      if (
        !Array.isArray(value?.workflow_runs) ||
        typeof value.total_count !== 'number' ||
        value.total_count > 100
      )
        return { mode: 'live', commit, status: 'unavailable', runs: [] };
      const runs = value.workflow_runs
        .map(object)
        .filter((r) => r.head_sha === commit)
        .map((r) => ({
          id: String(r.id),
          name: String(r.name ?? 'Workflow').slice(0, 100),
          status: String(r.status),
          conclusion: typeof r.conclusion === 'string' ? r.conclusion : null,
        }));
      const status = runs.some(
        (r) =>
          r.status === 'completed' &&
          [
            'failure',
            'cancelled',
            'timed_out',
            'action_required',
            'startup_failure',
            'stale',
          ].includes(r.conclusion ?? ''),
      )
        ? 'failed'
        : runs.length && runs.every((r) => r.status === 'completed' && r.conclusion === 'success')
          ? 'passed'
          : 'pending';
      return { mode: 'live', commit, status, runs };
    },
  };
}
