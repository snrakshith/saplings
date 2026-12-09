export type CatalogRepositoryBinding = {
  project: string;
  component: string;
  id: string;
  name: string;
};
export type CatalogRepositoryEvidence = {
  repositoryId: string;
  repository: string;
  commit: string;
  license: string | null;
  observedAt: string;
};
export type CatalogRepositoryHost = (
  project: string,
  component: string,
  commit: string,
) => Promise<CatalogRepositoryEvidence>;

const slug = /^[a-z0-9][a-z0-9-]{0,63}$/;
const commitPattern = /^[a-f0-9]{40}$/;
export function validCatalogCommit(value: unknown): value is string {
  return typeof value === 'string' && commitPattern.test(value);
}
export function projectLicense(value: unknown): string | null {
  return typeof value === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9.+-]{0,79}$/.test(value) &&
    !['NOASSERTION', 'NONE', 'OTHER'].includes(value.toUpperCase())
    ? value
    : null;
}
export function createCatalogRepositoryHost(
  bindings: readonly CatalogRepositoryBinding[],
  token: string,
  send: typeof fetch = fetch,
  now: () => string = () => new Date().toISOString(),
): CatalogRepositoryHost {
  if (!Array.isArray(bindings) || bindings.length > 500 || !token || /\s/.test(token))
    throw Error('Invalid repository evidence configuration.');
  const registry = new Map<string, CatalogRepositoryBinding>();
  for (const b of bindings) {
    if (
      !slug.test(b.project) ||
      !slug.test(b.component) ||
      !/^[1-9]\d{0,19}$/.test(b.id) ||
      !/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(b.name) ||
      typeof b.name !== 'string' ||
      b.name.split('/').some((s: string) => s === '.' || s === '..')
    )
      throw Error('Invalid repository binding.');
    const key = JSON.stringify([b.project, b.component]);
    if (registry.has(key)) throw Error('Duplicate repository binding.');
    registry.set(key, { ...b });
  }
  async function get(path: string, allowMissing = false) {
    const r = await send('https://api.github.com' + path, {
      headers: {
        authorization: 'Bearer ' + token,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (allowMissing && r.status === 404) {
      await r.body?.cancel();
      return null;
    }
    if (!r.ok || !r.body) {
      await r.body?.cancel();
      throw Error('Repository evidence unavailable.');
    }
    const reader = r.body.getReader(),
      chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 1024 * 1024) {
          await reader.cancel();
          throw Error('Repository response too large.');
        }
        chunks.push(part.value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      const value = JSON.parse(new TextDecoder().decode(bytes));
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw Error('Invalid repository response.');
      return value;
    } finally {
      reader.releaseLock();
    }
  }
  return async (project, component, commit) => {
    const b = registry.get(JSON.stringify([project, component]));
    if (!b || !validCatalogCommit(commit))
      throw Error('Repository or exact commit not configured.');
    try {
      const repo = await get('/repositories/' + b.id);
      if (String(repo?.id) !== b.id || repo?.full_name !== b.name)
        throw Error('Repository identity changed.');
      const resolved = await get('/repos/' + b.name + '/commits/' + commit);
      if (resolved?.sha !== commit) throw Error('Commit mismatch.');
      const license = await get('/repos/' + b.name + '/license?ref=' + commit, true);
      return {
        repositoryId: b.id,
        repository: b.name,
        commit,
        license: projectLicense(license?.license?.spdx_id),
        observedAt: now(),
      };
    } catch {
      throw Error('Configured repository evidence could not be verified.');
    }
  };
}
export function configuredCatalogRepositoryHost() {
  const bindings =
    process.env.SAPLINGS_CONSOLE_CATALOG_REPOSITORIES ??
    process.env.SAPLINGS_CONSOLE_RELEASE_REPOSITORIES;
  if (!bindings) return undefined;
  return createCatalogRepositoryHost(
    JSON.parse(bindings),
    process.env.SAPLINGS_CONSOLE_CATALOG_GITHUB_TOKEN ??
      process.env.SAPLINGS_CONSOLE_RELEASE_GITHUB_TOKEN ??
      '',
  );
}
