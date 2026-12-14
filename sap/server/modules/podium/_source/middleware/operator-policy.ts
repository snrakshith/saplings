import { createHash, timingSafeEqual } from 'node:crypto';
import type { ConsoleRole, ConsoleSession } from '../../contracts.js';
import { environments } from '../../environments.js';
import { isDeliveryPath, canonicalDeliveryPath } from './delivery-access-policy.js';

export type ConsoleGrant = ConsoleSession & {
  projects: readonly string[];
  platformOrganizations?: { id: string; name: string; role: string; projects: string[] }[];
  organizationEnforced?: boolean;
  machinePrincipal?: boolean;
  projectEnvironments?: Record<string, string[]>;
};
type Grant = ConsoleGrant & { digest: Buffer };
type Delegate = {
  id: string;
  role: Exclude<ConsoleRole, 'admin'>;
  projects: string[];
  tokenSha256: string;
  environments?: string[];
};
const key = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const digest = (value: string) => createHash('sha256').update(value).digest();

export function consoleGrants(token: string, input: unknown = []) {
  if (token.length < 32) throw Error('SAPLINGS_CONSOLE_TOKEN must be at least 32 characters.');
  if (!Array.isArray(input) || input.length > 100) throw Error('Invalid console operators.');
  const admin: Grant = { id: 'local-admin', role: 'admin', projects: [], digest: digest(token) };
  const grants: Grant[] = [admin];
  const allowedEnvironments: readonly string[] = [...environments, 'shared', 'default'];
  for (const item of input) {
    const entry = item as Partial<Delegate> | null;
    if (
      !entry ||
      typeof entry.id !== 'string' ||
      !key.test(entry.id) ||
      !entry.role ||
      !['viewer', 'editor', 'operator'].includes(entry.role) ||
      !Array.isArray(entry.projects) ||
      !entry.projects.length ||
      entry.projects.length > 100 ||
      entry.projects.some((project) => typeof project !== 'string' || !key.test(project)) ||
      new Set(entry.projects).size !== entry.projects.length ||
      (entry.environments !== undefined &&
        (!Array.isArray(entry.environments) ||
          !entry.environments.length ||
          entry.environments.some((environment) => !allowedEnvironments.includes(environment)) ||
          new Set(entry.environments).size !== entry.environments.length)) ||
      typeof entry.tokenSha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(entry.tokenSha256)
    )
      throw Error('Invalid console operator grant.');
    const hashed = Buffer.from(entry.tokenSha256, 'hex');
    if (grants.some((grant) => grant.id === entry.id || timingSafeEqual(grant.digest, hashed)))
      throw Error('Duplicate console operator grant.');
    grants.push({
      id: entry.id,
      role: entry.role,
      projects: [...entry.projects],
      ...(entry.environments && { environments: [...entry.environments] }),
      digest: hashed,
    });
  }
  return (authorization: string | undefined): Grant | undefined => {
    if (!authorization?.startsWith('Bearer ') || authorization.length > 8192) return undefined;
    const candidate = digest(authorization.slice(7));
    let matched: Grant | undefined;
    for (const grant of grants) {
      if (timingSafeEqual(grant.digest, candidate)) matched = grant;
    }
    return matched;
  };
}

/** Narrow the existing role grant to a server-configured project environment ceiling. */
export function scopeForProject(grant: ConsoleGrant, project: string): ConsoleGrant {
  const scopes = grant.projectEnvironments;
  if (grant.role === 'admin' || !scopes || !Object.hasOwn(scopes, project)) return grant;
  return {
    ...grant,
    environments: scopes[project]!.filter(
      (environment) => !grant.environments || grant.environments.includes(environment),
    ),
  };
}

export function scopeForPath(grant: ConsoleGrant, path: string): ConsoleGrant {
  const match = /^\/projects\/([a-z0-9][a-z0-9-]{0,39})(?:\/|$)/.exec(path);
  return match ? scopeForProject(grant, match[1]!) : grant;
}

/** Authorize canonical API paths; delegates cannot use encoded or ambiguous path segments. */
export function environmentAllowed(grant: ConsoleGrant, environment: string) {
  return grant.role === 'admin' || !grant.environments || grant.environments.includes(environment);
}

export function operatorMayAccess(
  grant: ConsoleGrant,
  method: string,
  path: string,
  targetEnvironment = 'default',
) {
  // Integrated delivery never grants machine or emergency bypass, even for admin-shaped principals.
  if (isDeliveryPath(path) && (!canonicalDeliveryPath(path) || grant.machinePrincipal || grant.id.startsWith('emergency:'))) return false;
  if (grant.role === 'admin') return true;
  grant = scopeForPath(grant, path);
  // Global emergency redemption can create a credential outside the live membership ceiling.
  // Keep it unavailable to strictly scoped browser principals until redemption is fenced too.
  if (grant.organizationEnforced && path === '/emergency-access') return false;
  if (grant.id.startsWith('emergency:') && path !== '/session' && path !== '/projects') {
    const parts = path.split('/');
    // Emergency access is limited to explicit environment-scoped operational routes; no shared or generic target mutations.
    const target =
      parts[5] === 'environments' ? parts[6] : parts[3] === 'infrastructure' ? parts[4] : undefined;
    if (!target || !grant.environments?.includes(target)) return false;
  }
  const read = method === 'GET' || method === 'HEAD';
  // Machine credentials cannot invoke global developer tools, organization administration or emergency grants.
  if (
    grant.machinePrincipal &&
    !path.startsWith('/projects/') &&
    !(read && ['/session', '/projects', '/directory-search', '/access-preview'].includes(path))
  )
    return false;
  if (path === '/platform-organizations') return read && grant.id.startsWith('sso:');
  if (path === '/platform-organizations/accept' || path === '/platform-organizations/create')
    return method === 'POST' && grant.id.startsWith('sso:');
  if (/^\/platform-organizations\/[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}\/admin$/.test(path))
    return grant.id.startsWith('sso:') && method === 'POST';
  if (path === '/emergency-access')
    return grant.id.startsWith('sso:') && (read || method === 'POST');
  if (read && ['/projects', '/session', '/access-preview', '/directory-search'].includes(path))
    return true;
  if (method === 'POST' && path === '/developer-tools') return true;
  // Global, read-only template previews and archives; registry mutation stays admin-only.
  if (path.startsWith('/batch-9/')) {
    if (read)
      return (
        ['/batch-9/templates', '/batch-9/versions'].includes(path) ||
        /^\/batch-9\/versions\/[a-z][a-z0-9-]{0,63}\/[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}(?:\/migration\/[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6})?$/.test(
          path,
        )
      );
    return (
      method === 'POST' &&
      (['/batch-9/preview', '/batch-9/source'].includes(path) ||
        /^\/batch-9\/versions\/[a-z][a-z0-9-]{0,63}\/[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}\/source$/.test(
          path,
        ))
    );
  }
  const parts = path.split('/').slice(1);
  if (parts.some((part) => !/^[a-zA-Z0-9_.:-]{1,128}$/.test(part))) return false;
  if (parts[0] === 'projects' && parts[2] === 'guide-feedback')
    return (
      method === 'POST' &&
      parts.length === 3 &&
      grant.projects.includes(parts[1]) &&
      environmentAllowed(grant, 'shared')
    );
  if (parts[0] === 'projects' && parts[2] === 'security-evidence') {
    if (
      !grant.projects.includes(parts[1]) ||
      !['development', 'staging', 'production'].includes(parts[3]) ||
      !environmentAllowed(grant, parts[3]) ||
      parts.length !== 5
    )
      return false;
    if (read) return ['findings', 'scans', 'releases'].includes(parts[4]);
    return (
      method === 'POST' &&
      ((grant.role === 'editor' &&
        ['assign', 'transition', 'request-exception'].includes(parts[4])) ||
        (grant.role === 'operator' &&
          [
            'ingest',
            'assign',
            'transition',
            'request-exception',
            'approve-exception',
            'proof',
          ].includes(parts[4])))
    );
  }
  if (parts[0] === 'projects' && parts[2] === 'scorecards') {
    if (
      !grant.projects.includes(parts[1]) ||
      !['development', 'staging', 'production'].includes(parts[3]) ||
      !environmentAllowed(grant, parts[3])
    )
      return false;
    if (read && parts.length === 6 && parts[4] === 'release')
      return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(parts[5]);
    if (parts.length !== 5) return false;
    if (read)
      return [
        'policy',
        'report',
        'export',
        'trend',
        'compare',
        'checklist',
        'team-report',
      ].includes(parts[4]);
    return (
      method === 'POST' &&
      ((grant.role === 'editor' && parts[4] === 'draft') ||
        (grant.role === 'operator' && ['approve', 'ingest'].includes(parts[4])))
    );
  }
  if (parts[0] === 'projects' && parts[2] === 'governance') {
    if (!grant.projects.includes(parts[1]) || !environmentAllowed(grant, 'shared')) return false;
    if (read) return parts.length === 3 || (parts.length === 4 && parts[3] === 'transfers');
    return (
      method === 'POST' &&
      grant.role === 'editor' &&
      parts.length === 4 &&
      ['transition', 'transfer'].includes(parts[3])
    );
  }
  if (parts[0] === 'projects' && parts[2] === 'applications' && parts[4] === 'wizard') {
    if (!grant.projects.includes(parts[1]) || !environmentAllowed(grant, 'shared')) return false;
    if (read)
      return (
        parts.length === 5 || (parts.length === 6 && ['targets', 'candidates'].includes(parts[5]))
      );
    return (
      method === 'POST' &&
      ((parts.length === 6 && parts[5] === 'review') ||
        (parts.length === 5 && grant.role === 'editor'))
    );
  }
  if (parts[0] === 'projects' && parts[2] === 'applications') {
    if (!grant.projects.includes(parts[1]) || !environmentAllowed(grant, 'shared')) return false;
    if (read)
      return (
        parts.length === 3 || parts.length === 4 || (parts.length === 5 && parts[4] === 'journey')
      );
    return (
      method === 'POST' &&
      grant.role === 'editor' &&
      (parts.length === 3 ||
        (parts.length === 5 && ['bind', 'transition', 'start'].includes(parts[4])))
    );
  }
  if (parts[0] === 'projects' && parts[2] === 'application-operations') {
    if (!grant.projects.includes(parts[1]) || !environmentAllowed(grant, 'shared')) return false;
    if (read) return parts.length === 4;
    return (
      method === 'POST' && grant.role === 'editor' && parts.length === 5 && parts[4] === 'cancel'
    );
  }
  if (parts[0] === 'projects' && parts[2] === 'developer-teams') {
    if (!grant.projects.includes(parts[1]) || !environmentAllowed(grant, 'shared')) return false;
    if (read)
      return (
        parts.length === 3 ||
        parts.length === 4 ||
        (parts.length === 5 && parts[4] === 'access-review')
      );
    if (method !== 'POST') return false;
    if (parts.length === 3) return grant.role === 'editor';
    if (parts.length !== 5) return false;
    if (parts[4] === 'invite-decision') return true;
    return (
      grant.role === 'editor' &&
      [
        'invite',
        'invite-revoke',
        'rename',
        'member-remove',
        'transfer-request',
        'transfer-approve',
        'role-create',
        'role-preview',
        'role-update',
        'role-archive',
        'role-assign',
      ].includes(parts[4])
    );
  }
  if (parts[0] === 'projects' && parts[2] === 'provisioning')
    return (
      read &&
      parts.length === 3 &&
      grant.projects.includes(parts[1]) &&
      environmentAllowed(grant, 'shared')
    );
  if (parts[0] === 'projects' && parts[2] === 'catalog-components') {
    if (!grant.projects.includes(parts[1]) || !environmentAllowed(grant, 'shared')) return false;
    if (read)
      return (
        parts.length === 3 ||
        parts.length === 4 ||
        (parts.length === 5 &&
          ['incoming', 'outgoing', 'ownership', 'repository-evidence', 'sdk-summary', 'decisions'].includes(parts[4]))
      );
    return (
      method === 'POST' &&
      ((parts.length === 3 && grant.role === 'editor') ||
        (parts.length === 5 &&
          ['dependencies', 'repository-refresh', 'decisions'].includes(parts[4]) &&
          grant.role === 'editor') ||
        (parts.length === 5 && parts[4] === 'archive' && grant.role === 'operator'))
    );
  }
  if (parts[0] === 'projects' && parts[2] === 'software-releases') {
    if (!grant.projects.includes(parts[1]) || !environmentAllowed(grant, 'shared')) return false;
    if (read)
      return (
        parts.length === 3 ||
        (parts.length === 5 && ['source', 'history', 'archive-preflight'].includes(parts[4]))
      );
    return (
      method === 'POST' &&
      ((parts.length === 3 && grant.role === 'editor') ||
        (parts.length === 4 && grant.role === 'operator'))
    );
  }
  if (parts[0] === 'projects' && parts[2] === 'infrastructure') {
    if (
      !grant.projects.includes(parts[1]) ||
      !['development', 'staging', 'production'].includes(parts[3]) ||
      !environmentAllowed(grant, parts[3])
    )
      return false;
    if (read)
      return (
        parts.length === 6 ||
        (parts.length === 7 &&
          [
            'secret-evidence',
            'secret-policy',
            'logs',
            'trace',
            'metrics',
            'slo',
            'incidents',
            'cost',
            'governance',
          ].includes(parts[6]))
      );
    if (method !== 'POST' || parts.length !== 7) return false;
    if (['rotate-secret', 'configure-slo'].includes(parts[6]))
      return grant.role === 'operator' && !grant.id.startsWith('emergency:');
    if (parts[6] === 'governance') return ['editor', 'operator'].includes(grant.role);
    return grant.role === 'editor'
      ? ['propose', 'cancel', 'rollback', 'remediate'].includes(parts[6])
      : grant.role === 'operator' &&
          ['approve', 'execute', 'recover-interrupted', 'reconcile', 'recover-previous'].includes(
            parts[6],
          );
  }
  if (parts[0] !== 'projects' || !grant.projects.includes(parts[1]) || parts[2] !== 'tenants')
    return false;
  if (parts[4] === 'environments' && !environmentAllowed(grant, parts[5])) return false;
  if (parts[4] === 'environments' && parts[6] === 'delivery-platform') {
    if (!environments.some((item) => item === parts[5]) || grant.machinePrincipal || grant.id.startsWith('emergency:')) return false;
    if (parts.length === 7) return read;
    if(parts[7]==='runtime'){
      if(!['flow','altair'].includes(parts[8]??''))return false;
      if(parts.length===9)return read||(method==='POST'&&grant.role==='editor');
      if(parts.length===10&&['dashboard','observations'].includes(parts[9]??''))return read;
      if(parts.length===10&&parts[9]==='services')return parts[8]==='altair'&&(read||(method==='POST'&&grant.role==='editor'));
      if(parts.length===10&&parts[9]==='profiles')return parts[8]==='flow'&&(read||(method==='POST'&&grant.role==='editor'));
      if(parts.length===10&&parts[9]==='preview')return method==='POST'&&grant.role==='editor';
      if(parts.length===10)return read&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(parts[9]??'');
      if(parts.length!==11||!/^[a-f0-9-]{36}$/.test(parts[9]??''))return false;
      if(parts[10]==='rollout')return parts[8]==='flow'&&(read||(method==='POST'&&grant.role==='operator'));
      return (read&&(['history','diagnostics'].includes(parts[10]??'')||(parts[8]==='altair'&&parts[10]==='health')))||(method==='POST'&&grant.role==='operator'&&['approve','cancel','reconcile'].includes(parts[10]??''));
    }
    if (parts[7] !== 'websites') return false;
    if (parts.length === 8) return read || (method === 'POST' && grant.role === 'editor');
    if(parts[8]==='previews')return /^pr-[1-9][0-9]{0,9}$/.test(parts[9]??'')&&((read&&parts.length===10)||(method==='POST'&&grant.role==='operator'&&parts.length===11&&parts[10]==='retire'));
    if (parts[8] === 'domains') return method === 'POST' && ((parts.length === 9 && grant.role === 'editor') || (parts.length === 10 && parts[9] === 'verify' && grant.role === 'operator'));
    if(parts.length===9)return read&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(parts[8]??'');
    return parts.length === 10 && /^[a-f0-9-]{36}$/.test(parts[8] ?? '') &&
      ((read && parts[9] === 'history') || (method === 'POST' && grant.role === 'operator' && ['approve','select'].includes(parts[9]??'')));
  }
  if (parts[4] === 'environments' && parts[6] === 'kingsman-admin')
    return (
      parts.length === 7 &&
      grant.role === 'operator' &&
      !grant.id.startsWith('emergency:') &&
      (read || method === 'POST')
    );
  if (parts[4] === 'environments' && parts[6] === 'runtime-inspection')
    return (
      read &&
      parts.length === 8 &&
      ['kingsman', 'harbor'].includes(parts[7]) &&
      !grant.id.startsWith('emergency:')
    );
  if (parts[4] === 'environments' && parts[6] === 'kingsman-redirect-validation')
    return method === 'POST' && parts.length === 7 && !grant.id.startsWith('emergency:');
  if (parts[4] === 'environments' && parts[6] === 'harbor-runtime') {
    if (read) return parts.length === 7;
    return (
      method === 'POST' &&
      parts.length === 8 &&
      ((['editor', 'operator'].includes(grant.role) && parts[7] === 'preview') ||
        (grant.role === 'editor' && ['propose', 'rollback'].includes(parts[7])) ||
        (grant.role === 'operator' && parts[7] === 'approve'))
    );
  }
  if (parts[4] === 'environments' && parts[6] === 'identity-provisioning')
    return (
      parts.length === 7 &&
      !grant.id.startsWith('emergency:') &&
      grant.role === 'operator' &&
      (read || method === 'POST')
    );
  if (parts[4] === 'environments' && parts[6] === 'runtime-tenant' && parts[7] === 'offboarding') {
    return parts.length === 8 && (read || (method === 'POST' && grant.role === 'operator'));
  }
  if (parts[4] === 'environments' && parts[6] === 'integration-tools') {
    if (
      grant.id.startsWith('emergency:') ||
      !['development', 'staging', 'production', 'test'].includes(parts[5])
    )
      return false;
    if (read) return parts.length === 7;
    return (
      method === 'POST' &&
      parts.length === 8 &&
      ((grant.role === 'editor' && parts[7] === 'review-plugin') ||
        (grant.role === 'operator' &&
          [
            'activate-plugin',
            'revoke-plugin',
            'rebuild-index',
            'advance-index',
            'invoke-plugin',
          ].includes(parts[7])) ||
        (['viewer', 'editor', 'operator'].includes(grant.role) && parts[7] === 'query-index'))
    );
  }
  if (parts[4] === 'environments' && parts[6] === 'adapters') {
    if (!['development', 'staging', 'production', 'test'].includes(parts[5])) return false;
    if (read)
      return (
        parts.length === 7 ||
        parts.length === 8 ||
        (parts.length === 9 && ['history', 'audit', 'resilience', 'replacement'].includes(parts[8]))
      );
    return (
      method === 'POST' &&
      parts.length === 9 &&
      ((grant.role === 'editor' && ['draft', 'rollback', 'preflight'].includes(parts[8])) ||
        (grant.role === 'operator' &&
          ['approve', 'probe', 'revoke', 'deactivate', 'preflight', 'resilience'].includes(
            parts[8],
          )))
    );
  }
  if (parts[4] === 'setup' && !environmentAllowed(grant, 'shared')) return false;
  if (
    parts[4] === 'services' &&
    parts[5] !== 'targets' &&
    !environmentAllowed(grant, targetEnvironment)
  )
    return false;
  // Cross-runtime comparison uses POST to avoid exposing tokens or snapshot data
  // in query strings. The route enforces operation-specific mutation privileges.
  if (
    method === 'POST' &&
    parts.length === 8 &&
    parts[4] === 'services' &&
    parts[5] === 'config' &&
    parts[7] === 'cross-runtime'
  )
    return ['viewer', 'editor', 'operator'].includes(grant.role);
  if (
    method === 'POST' &&
    parts.length === 7 &&
    parts[4] === 'services' &&
    parts[5] === 'operations' &&
    parts[6] === 'onboarding'
  )
    return (
      !grant.id.startsWith('emergency:') && ['viewer', 'editor', 'operator'].includes(grant.role)
    );
  if (
    method === 'POST' &&
    parts.length === 8 &&
    parts[4] === 'environments' &&
    parts[6] === 'setup' &&
    parts[7] === 'review'
  )
    return !grant.id.startsWith('emergency:') && ['editor', 'operator'].includes(grant.role);
  if (
    method === 'PUT' &&
    parts.length === 9 &&
    parts[4] === 'environments' &&
    parts[6] === 'setup' &&
    parts[7] === 'bindings'
  )
    return !grant.id.startsWith('emergency:') && grant.role === 'editor';
  if (read) return parts.length >= 4;
  if (parts.length <= 4 && !environmentAllowed(grant, 'shared')) return false;
  if (grant.role === 'viewer') return false;
  if (
    method === 'POST' &&
    parts.length === 8 &&
    parts[4] === 'environments' &&
    parts[6] === 'platform' &&
    parts[7] === 'review'
  )
    return grant.role === 'editor' || grant.role === 'operator';
  if (
    method === 'POST' &&
    parts.length === 8 &&
    parts[4] === 'environments' &&
    parts[6] === 'platform' &&
    parts[7] === 'promote'
  )
    return grant.role === 'editor';
  if (grant.role === 'operator')
    return (
      method === 'POST' &&
      ((parts.length >= 6 && parts[4] === 'services') ||
        (parts.length === 7 && parts[4] === 'environments' && parts[6] === 'runtime-tenant'))
    );
  if (method === 'POST' && parts.length === 3) return true;
  if (method === 'PUT' && parts.length === 4) return true;
  if (method === 'PUT' && parts.length === 5 && parts[4] === 'name')
    return environmentAllowed(grant, 'shared');
  if (
    method === 'PUT' &&
    parts.length === 7 &&
    parts[4] === 'environments' &&
    parts[6] === 'platform'
  )
    return true;
  const setup =
    parts[4] === 'setup' ? 4 : parts[4] === 'environments' && parts[6] === 'setup' ? 6 : -1;
  if (setup === -1) return false;
  return (
    (method === 'PUT' && parts.length === setup + 2) ||
    (method === 'POST' && parts.length === setup + 3 && parts[setup + 2] === 'preview')
  );
}
