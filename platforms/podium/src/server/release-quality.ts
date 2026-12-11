import { readFileSync } from 'node:fs';
import { InputError } from './input.js';

type ReleaseIdentity = { id: string; revision: number; digest: string; status: string };
type Binding = {
  project: string;
  release: string;
  revision: number;
  digest: string;
  repositoryId: string;
  repository: string;
  ref: string;
};
export type ReleaseHead = {
  repository: string;
  repositoryId: string;
  ref: string;
  commit: string;
  observedAt: number;
  release: string;
  revision: number;
  digest: string;
};
const hex = (v: unknown, n: number): v is string =>
  typeof v === 'string' && v.length === n && /^[a-f0-9]+$/.test(v);
const slug = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(v);
const releaseId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
export function requiredReleaseGates(): string[] {
  const ids: unknown = JSON.parse(
    readFileSync(
      new URL('../../../../scripts/release/required-gates.json', import.meta.url),
      'utf8',
    ),
  );
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 100 ||
    ids.some((id) => !slug(id)) ||
    new Set(ids).size !== ids.length
  )
    throw Error('Invalid canonical release gate registry.');
  return ids;
}
export function createReleaseHeadHost(
  input: unknown,
  token: string,
  send: typeof fetch = fetch,
  now = Date.now,
) {
  if (!Array.isArray(input) || input.length > 500 || !token || /\s/.test(token))
    throw Error('Invalid release head configuration.');
  const registry = new Map<string, Binding>();
  for (const b of input) {
    if (
      !b ||
      typeof b !== 'object' ||
      !slug(b.project) ||
      !releaseId(b.release) ||
      !Number.isSafeInteger(b.revision) ||
      b.revision < 1 ||
      !hex(b.digest, 64) ||
      typeof b.repositoryId !== 'string' ||
      !/^[1-9]\d{0,19}$/.test(b.repositoryId) ||
      typeof b.repository !== 'string' ||
      !/^[a-zA-Z0-9_.-]{1,100}\/[a-zA-Z0-9_.-]{1,100}$/.test(b.repository) ||
      b.repository.split('/').some((p: string) => p === '.' || p === '..') ||
      typeof b.ref !== 'string' ||
      !/^refs\/(heads|tags)\/[a-zA-Z0-9][a-zA-Z0-9_./-]{0,159}$/.test(b.ref) ||
      b.ref.includes('..') ||
      b.ref.endsWith('/') ||
      b.ref.includes('//')
    )
      throw Error('Invalid release head binding.');
    const k = JSON.stringify([b.project, b.release]);
    if (registry.has(k)) throw Error('Duplicate release head binding.');
    registry.set(k, {
      project: b.project,
      release: b.release,
      revision: b.revision,
      digest: b.digest,
      repositoryId: b.repositoryId,
      repository: b.repository,
      ref: b.ref,
    });
  }
  async function get(path: string) {
    const response = await send('https://api.github.com' + path, {
      headers: {
        authorization: 'Bearer ' + token,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw Error('Repository unavailable');
    }
    const reader = response.body.getReader(),
      parts: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const p = await reader.read();
        if (p.done) break;
        bytes += p.value.length;
        if (bytes > 1024 * 1024) {
          await reader.cancel();
          throw Error('Oversized repository response');
        }
        parts.push(p.value);
      }
      return JSON.parse(Buffer.concat(parts).toString('utf8'));
    } finally {
      reader.releaseLock();
    }
  }
  return async (project: string, release: ReleaseIdentity): Promise<ReleaseHead> => {
    const b = registry.get(JSON.stringify([project, release.id]));
    if (
      !b ||
      b.revision !== release.revision ||
      b.digest !== release.digest ||
      release.status === 'archived'
    )
      throw new InputError('Release has no matching current repository binding.', 409);
    try {
      const repo = await get('/repositories/' + b.repositoryId);
      if (String(repo.id) !== b.repositoryId || repo.full_name !== b.repository)
        throw Error('Repository identity changed');
      const ref = await get(
        '/repos/' +
          b.repository +
          '/git/ref/' +
          b.ref.slice(5).split('/').map(encodeURIComponent).join('/'),
      );
      if (ref.ref !== b.ref || ref.object?.type !== 'commit' || !hex(ref.object.sha, 40))
        throw Error('Ref does not resolve directly to a commit');
      const commit = await get('/repos/' + b.repository + '/commits/' + ref.object.sha);
      if (commit.sha !== ref.object.sha) throw Error('Commit mismatch');
      return {
        repository: b.repository,
        repositoryId: b.repositoryId,
        ref: b.ref,
        commit: commit.sha,
        observedAt: now(),
        release: release.id,
        revision: release.revision,
        digest: release.digest,
      };
    } catch {
      throw new InputError('Configured release head could not be verified.', 502);
    }
  };
}
export function configuredReleaseHeadHost() {
  const bindings = process.env.SAPLINGS_CONSOLE_RELEASE_HEAD_BINDINGS,
    token = process.env.SAPLINGS_CONSOLE_RELEASE_GITHUB_TOKEN;
  if (!bindings) return undefined;
  return createReleaseHeadHost(JSON.parse(bindings), token ?? '');
}
export type ReleaseHeadHost = ReturnType<typeof createReleaseHeadHost>;
