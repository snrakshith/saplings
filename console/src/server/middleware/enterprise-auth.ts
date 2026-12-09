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
  /** Explicit host mapping, scoped to the configured issuer; never grants project access. */
  platformOrganizations?: {
    id: string;
    name: string;
    projects: string[];
    projectEnvironments?: Record<string, string[]>;
    provisionerSubject?: string;
    allowArchive?: boolean;
  }[];
  /** Explicit host authorization of dedicated managed machine identities; never inferred from project labels. */
  platformMachines?: {
    id: string;
    organizationId: string;
    role: Exclude<ConsoleGrant['role'], 'admin'>;
    projects: string[];
    environments: string[];
  }[];
  /** Enables the native Kingsman administration port; requires enforced membership. */
  platformOrganizationAdmin?: boolean;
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
  const bindings = new Map<string, NonNullable<Settings['platformOrganizations']>[number]>();
  const boundProjects = new Set<string>();
  const orgKey = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/;
  if (settings.platformOrganizations !== undefined) {
    if (
      !Array.isArray(settings.platformOrganizations) ||
      settings.platformOrganizations.length > 50
    )
      throw Error('Invalid platform organization bindings.');
    for (const org of settings.platformOrganizations) {
      if (
        !org ||
        typeof org.id !== 'string' ||
        !orgKey.test(org.id) ||
        bindings.has(org.id) ||
        typeof org.name !== 'string' ||
        !org.name.trim() ||
        org.name.length > 100 ||
        !Array.isArray(org.projects) ||
        org.projects.length > 100 ||
        org.projects.some((project) => typeof project !== 'string' || !key.test(project)) ||
        new Set(org.projects).size !== org.projects.length ||
        org.projects.some((project) => boundProjects.has(project)) ||
        (org.provisionerSubject !== undefined &&
          (typeof org.provisionerSubject !== 'string' ||
            !org.provisionerSubject ||
            org.provisionerSubject.length > 512)) ||
        (org.allowArchive !== undefined && typeof org.allowArchive !== 'boolean') ||
        (org.allowArchive === true && org.projects.length !== 0)
      )
        throw Error('Invalid or overlapping platform organization binding.');
      const scope = org.projectEnvironments;
      if (
        scope !== undefined &&
        (!scope ||
          typeof scope !== 'object' ||
          Array.isArray(scope) ||
          Object.entries(scope).some(
            ([project, values]) =>
              !org.projects.includes(project) ||
              !Array.isArray(values) ||
              !values.length ||
              values.some((environment) => !allowed.includes(environment)) ||
              new Set(values).size !== values.length,
          ))
      )
        throw Error('Invalid organization project environment scope.');
      for (const project of org.projects) boundProjects.add(project);
      bindings.set(org.id, {
        ...org,
        name: org.name.trim(),
        projects: [...org.projects],
        ...(scope && {
          projectEnvironments: Object.fromEntries(
            Object.entries(scope).map(([project, values]) => [project, [...values]]),
          ),
        }),
      });
    }
  }
  // A configured organization map is an authorization boundary, not a discovery hint.
  // Standalone identity configurations without any organization map remain independent.
  const strict = settings.platformOrganizations !== undefined;
  if (strict && !bindings.size)
    throw Error('Organization enforcement requires explicit organization bindings.');
  if (
    (settings.platformOrganizationAdmin !== undefined &&
      typeof settings.platformOrganizationAdmin !== 'boolean') ||
    (settings.platformOrganizationAdmin && !strict)
  )
    throw Error('Platform administration requires enforced organization membership.');
  const machines = new Map<string, NonNullable<Settings['platformMachines']>[number]>();
  if (settings.platformMachines !== undefined) {
    if (
      !strict ||
      !Array.isArray(settings.platformMachines) ||
      settings.platformMachines.length > 100
    )
      throw Error('Platform machines require explicit organization bindings.');
    for (const machine of settings.platformMachines) {
      const organization = machine && bindings.get(machine.organizationId);
      if (
        !organization ||
        !/^managed:[a-f0-9-]{36}$/.test(machine.id) ||
        machines.has(machine.id) ||
        !['viewer', 'editor', 'operator'].includes(machine.role) ||
        !Array.isArray(machine.projects) ||
        !machine.projects.length ||
        new Set(machine.projects).size !== machine.projects.length ||
        machine.projects.some((project) => !organization.projects.includes(project)) ||
        !Array.isArray(machine.environments) ||
        !machine.environments.length ||
        new Set(machine.environments).size !== machine.environments.length ||
        machine.environments.some((environment) => !allowed.includes(environment))
      )
        throw Error('Invalid platform machine binding.');
      machines.set(machine.id, {
        ...machine,
        projects: [...machine.projects],
        environments: [...machine.environments],
      });
    }
  }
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
      (!strict && !grant.projects.length) ||
      grant.projects.length > 100 ||
      grant.projects.some((project) => typeof project !== 'string' || !key.test(project)) ||
      (grant.environments !== undefined &&
        (!Array.isArray(grant.environments) ||
          !grant.environments.length ||
          grant.environments.some((environment) => !allowed.includes(environment)))) ||
      subjects.has(grant.subject)
    )
      throw Error('Invalid enterprise subject grant.');
    if (strict && grant.projects.some((project) => !boundProjects.has(project)))
      throw Error('Every enforced enterprise project must have an organization binding.');
    ids.add(grant.id);
    subjects.set(grant.subject, {
      id: 'sso:' + grant.id,
      role: grant.role,
      projects: [...grant.projects],
      ...(grant.environments && { environments: [...grant.environments] }),
    });
  }
  for (const binding of bindings.values()) {
    if (
      binding.provisionerSubject &&
      (!strict || !settings.platformOrganizationAdmin || !subjects.has(binding.provisionerSubject))
    )
      throw Error('Organization provisioner requires an explicit enterprise subject grant.');
  }
  function hostProjectCeiling(subject: string, organizationId: string) {
    const grant = subjects.get(subject),
      org = bindings.get(organizationId);
    if (!grant || !org) return {} as Record<string, string[]>;
    return Object.fromEntries(
      org.projects
        .filter((project) => grant.projects.includes(project))
        .map((project) => [
          project,
          (org.projectEnvironments?.[project] ?? [...allowed]).filter(
            (environment) => !grant.environments || grant.environments.includes(environment),
          ),
        ]),
    );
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
      const nativeBindings = new Map<string, { organizationId: string; environments: string[] }>();
      if (settings.platformOrganizationAdmin) {
        const rows = claims.platform_project_bindings;
        if (!Array.isArray(rows) || rows.length > 200) return undefined;
        for (const row of rows) {
          if (
            !row ||
            typeof row.id !== 'string' ||
            !key.test(row.id) ||
            nativeBindings.has(row.id) ||
            typeof row.organizationId !== 'string' ||
            !orgKey.test(row.organizationId) ||
            row.active !== true ||
            !Number.isSafeInteger(row.revision) ||
            row.revision < 1 ||
            !Array.isArray(row.environments) ||
            !row.environments.length ||
            row.environments.some(
              (environment: unknown) =>
                typeof environment !== 'string' || !allowed.includes(environment),
            ) ||
            new Set(row.environments).size !== row.environments.length
          )
            return undefined;
          nativeBindings.set(row.id, {
            organizationId: row.organizationId,
            environments: [...row.environments],
          });
        }
      }
      if (authorization.startsWith('Bearer sop_')) {
        if (
          !strict ||
          !settings.platformOrganizationAdmin ||
          expectedSubject !== undefined ||
          claims.client_id !== settings.clientId
        )
          return undefined;
        const credentialId = /^Bearer sop_([a-f0-9-]{36})\.[A-Za-z0-9_-]{43}$/.exec(
          authorization,
        )?.[1];
        const machine = claims.platform_service_account;
        if (
          !credentialId ||
          !machine ||
          machine.id !== credentialId ||
          typeof machine.id !== 'string' ||
          !/^[a-f0-9-]{36}$/.test(machine.id) ||
          claims.sub !== 'platform-machine:' + machine.id ||
          typeof machine.organizationId !== 'string' ||
          !['viewer', 'editor', 'operator'].includes(machine.role) ||
          !Array.isArray(machine.projects) ||
          !machine.projects.length ||
          machine.projects.length > 20 ||
          machine.projects.some(
            (project: unknown) => typeof project !== 'string' || !key.test(project),
          ) ||
          new Set(machine.projects).size !== machine.projects.length ||
          !Array.isArray(machine.environments) ||
          !machine.environments.length ||
          machine.environments.some(
            (environment: unknown) =>
              typeof environment !== 'string' || !allowed.includes(environment),
          ) ||
          new Set(machine.environments).size !== machine.environments.length
        )
          return undefined;
        const binding = bindings.get(machine.organizationId);
        if (!binding) return undefined;
        const projectEnvironments: Record<string, string[]> = Object.create(null);
        const projects = (machine.projects as string[]).filter((project) => {
          const native = nativeBindings.get(project);
          if (!binding.projects.includes(project) || native?.organizationId !== binding.id)
            return false;
          const scope = (machine.environments as string[]).filter(
            (environment) =>
              native.environments.includes(environment) &&
              (!binding.projectEnvironments?.[project] ||
                binding.projectEnvironments[project]!.includes(environment)),
          );
          if (!scope.length) return false;
          projectEnvironments[project] = scope;
          return true;
        });
        if (!projects.length) return undefined;
        return {
          id: claims.sub,
          role: machine.role as ConsoleGrant['role'],
          projects,
          environments: [...machine.environments] as string[],
          projectEnvironments,
          machinePrincipal: true,
          organizationEnforced: true,
        };
      }
      const grant = subjects.get(claims.sub);
      if (!grant || settings.platformOrganizations === undefined) return grant;
      const memberships: unknown = claims.organization_memberships;
      // Membership metadata is only usable with an explicit subject-bound browser verification.
      // Mapped enterprise identity always fails closed.
      if (expectedSubject === undefined || !Array.isArray(memberships) || memberships.length > 50)
        return undefined;
      const seen = new Set<string>();
      const organizations: NonNullable<ConsoleGrant['platformOrganizations']> = [];
      const projectEnvironments: Record<string, string[]> = Object.create(null);
      for (const membership of memberships) {
        if (
          !membership ||
          typeof membership.id !== 'string' ||
          !orgKey.test(membership.id) ||
          seen.has(membership.id) ||
          typeof membership.role !== 'string' ||
          !/^[a-zA-Z0-9_.:-]{1,100}$/.test(membership.role)
        )
          return undefined;
        seen.add(membership.id);
        const binding = bindings.get(membership.id);
        if (binding) {
          const projects = binding.projects.filter((project) => {
            if (!grant.projects.includes(project)) return false;
            const native = nativeBindings.get(project);
            if (settings.platformOrganizationAdmin && native?.organizationId !== binding.id)
              return false;
            const configured =
              binding.projectEnvironments && Object.hasOwn(binding.projectEnvironments, project)
                ? binding.projectEnvironments[project]
                : undefined;
            if (!configured && !native) return true;
            const effective = (configured ?? [...allowed]).filter(
              (environment) =>
                (!native || native.environments.includes(environment)) &&
                (!grant.environments || grant.environments.includes(environment)),
            );
            if (!effective.length) return false;
            projectEnvironments[project] = effective;
            return true;
          });
          organizations.push({
            id: binding.id,
            name:
              typeof membership.name === 'string' &&
              membership.name.trim() &&
              membership.name.length <= 100
                ? membership.name
                : binding.name,
            role: membership.role,
            projects,
          });
        }
      }
      return {
        ...grant,
        platformOrganizations: organizations,
        organizationEnforced: true,
        ...(Object.keys(projectEnvironments).length && { projectEnvironments }),
        projects: grant.projects.filter((project) =>
          organizations.some((org) => org.projects.includes(project)),
        ),
      };
    } catch {
      return undefined;
    }
  };
  // Return public grant metadata only; subject identifiers, token and introspection credentials remain private.
  return Object.assign(authenticate, {
    organizationAdminEnabled: settings.platformOrganizationAdmin === true,
    organizationProjectCeiling: hostProjectCeiling,
    scopeMachineGrant(grant: ConsoleGrant): ConsoleGrant | undefined {
      if (!strict || grant.role === 'admin' || grant.machinePrincipal) return grant;
      if (settings.platformOrganizationAdmin) return undefined;
      const machine = machines.get(grant.id);
      if (!machine || machine.role !== grant.role || !grant.environments) return undefined;
      const binding = bindings.get(machine.organizationId)!;
      const projectEnvironments: Record<string, string[]> = Object.create(null);
      const projects = grant.projects.filter((project) => {
        if (!machine.projects.includes(project) || !binding.projects.includes(project))
          return false;
        const ceiling = binding.projectEnvironments?.[project] ?? machine.environments;
        const effective = machine.environments.filter(
          (environment) =>
            grant.environments!.includes(environment) && ceiling.includes(environment),
        );
        if (!effective.length) return false;
        projectEnvironments[project] = effective;
        return true;
      });
      if (!projects.length) return undefined;
      return {
        ...grant,
        projects,
        projectEnvironments,
        organizationEnforced: true,
        machinePrincipal: true,
      };
    },
    organizationIsConfigured: (id: string) => bindings.has(id),
    organizationCreationSlots: (subject: string) =>
      [...bindings.values()]
        .filter((binding) => binding.provisionerSubject === subject)
        .map(({ id, name }) => ({ id, name })),
    organizationCanArchive: (id: string) => {
      const binding = bindings.get(id);
      return binding?.allowArchive === true && binding.projects.length === 0;
    },
    async organizationOperation(
      authorization: string,
      orgId: string,
      operation: Record<string, unknown>,
      allowedProjects: string[] = [],
      requestId?: string,
    ) {
      if (!settings.platformOrganizationAdmin || !/^Bearer \S{16,8192}$/.test(authorization))
        throw new Error('Platform organization administration is not configured.');
      const url = new URL(
        issuer.href.replace(/\/$/, '') + '/protocol/openid-connect/organization-admin',
      );
      const response = await send(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: new URLSearchParams({
          client_id: settings.clientId,
          client_secret: settings.clientSecret,
          token: authorization.slice(7),
          organization_id: orgId,
          operation: JSON.stringify(operation),
          allowed_projects: JSON.stringify(allowedProjects),
          ...(requestId && { request_id: requestId }),
        }),
      });
      if (!response.body) throw Error('Identity provider response unavailable.');
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          bytes += part.value.byteLength;
          if (bytes > 65536) {
            await reader.cancel();
            throw Error('Identity response too large.');
          }
          chunks.push(part.value);
        }
      } finally {
        reader.releaseLock();
      }
      if (!response.ok)
        return {
          status: [400, 401, 403, 404, 409, 429].includes(response.status) ? response.status : 503,
          data: { error: 'Identity provider rejected the organization operation.' },
        };
      return { status: 200, data: JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown };
    },
    reviewGrants: () =>
      [...subjects.values()].map((g) => ({
        id: g.id,
        role: g.role,
        projects: [...g.projects],
        environments: g.environments ? [...g.environments] : undefined,
      })),
  });
}
