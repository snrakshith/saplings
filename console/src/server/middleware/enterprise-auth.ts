import { environments } from '../../environments.js';
import type { ConsoleGrant } from './operator-policy.js';

type SubjectGrant = ConsoleGrant & { subject: string };
type Settings = {
  endpoint: string;
  issuer: string;
  audience: string;
  clientId: string;
  clientSecret: string;
  grants: SubjectGrant[];
};
const key = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const allowed: readonly string[] = [...environments, 'shared', 'default'];

export function enterpriseAuthenticator(settings: Settings, send: typeof fetch = fetch) {
  const endpoint = new URL(settings.endpoint);
  const issuer = new URL(settings.issuer);
  if (
    [endpoint, issuer].some(
      (url) => url.protocol !== 'https:' || url.username || url.password || url.hash || url.search,
    ) ||
    !settings.audience ||
    !settings.clientId ||
    !settings.clientSecret ||
    !Array.isArray(settings.grants) ||
    !settings.grants.length ||
    settings.grants.length > 100
  )
    throw Error('Invalid enterprise console identity settings.');
  const subjects = new Map<string, ConsoleGrant>();
  const ids = new Set<string>();
  for (const grant of settings.grants) {
    if (
      !grant ||
      typeof grant.subject !== 'string' ||
      !grant.subject ||
      grant.subject.length > 512 ||
      !key.test(grant.id) ||
      grant.id === 'local-admin' ||
      ids.has(grant.id) ||
      !['viewer', 'editor', 'operator'].includes(grant.role) ||
      !Array.isArray(grant.projects) ||
      !grant.projects.length ||
      grant.projects.length > 100 ||
      grant.projects.some((project) => typeof project !== 'string' || !key.test(project)) ||
      (grant.environments !== undefined &&
        (!Array.isArray(grant.environments) ||
          !grant.environments.length ||
          grant.environments.some((environment) => !allowed.includes(environment)))) ||
      subjects.has(grant.subject)
    )
      throw Error('Invalid enterprise subject grant.');
    ids.add(grant.id);
    subjects.set(grant.subject, {
      id: 'sso:' + grant.id,
      role: grant.role,
      projects: [...grant.projects],
      ...(grant.environments && { environments: [...grant.environments] }),
    });
  }
  const authenticate = async (
    authorization: string | undefined,
    expectedSubject?: string,
  ): Promise<ConsoleGrant | undefined> => {
    if (!authorization || !/^Bearer \S{16,8192}$/.test(authorization)) return;
    try {
      const response = await send(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
        headers: {
          authorization:
            'Basic ' +
            Buffer.from(
              encodeURIComponent(settings.clientId) +
                ':' +
                encodeURIComponent(settings.clientSecret),
            ).toString('base64'),
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: new URLSearchParams({
          token: authorization.slice(7),
          token_type_hint: 'access_token',
        }),
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        return;
      }
      const reader = response.body.getReader();
      let size = 0;
      const chunks: Uint8Array[] = [];
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          size += chunk.value.byteLength;
          if (size > 16384) {
            await reader.cancel();
            return;
          }
          chunks.push(chunk.value);
        }
      } finally {
        reader.releaseLock();
      }
      const claims = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const now = Math.floor(Date.now() / 1000);
      if (
        claims.active !== true ||
        claims.iss !== settings.issuer ||
        typeof claims.sub !== 'string' ||
        (expectedSubject !== undefined && claims.sub !== expectedSubject) ||
        typeof claims.exp !== 'number' ||
        !Number.isSafeInteger(claims.exp) ||
        claims.exp <= now ||
        (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > now)) ||
        !(
          claims.aud === settings.audience ||
          (Array.isArray(claims.aud) &&
            claims.aud.every(
              (audience: unknown) => typeof audience === 'string' && audience.length > 0,
            ) &&
            claims.aud.length === 1 &&
            claims.aud[0] === settings.audience)
        ) ||
        (claims.token_type !== undefined && String(claims.token_type).toLowerCase() !== 'bearer')
      )
        return;
      return subjects.get(claims.sub);
    } catch {
      return undefined;
    }
  };
  // Return public grant metadata only; subject identifiers, token and introspection credentials remain private.
  return Object.assign(authenticate, {
    reviewGrants: () =>
      [...subjects.values()].map((g) => ({
        id: g.id,
        role: g.role,
        projects: [...g.projects],
        environments: g.environments ? [...g.environments] : undefined,
      })),
  });
}
