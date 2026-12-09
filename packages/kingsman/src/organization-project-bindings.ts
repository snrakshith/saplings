import { organizationAuditCorrelation } from './organization-audit-context.js';
import type { IdentityStore } from './types.js';
import { IdentityError } from './config.js';
import { randomUUID } from 'node:crypto';

const collection = 'platform-project-bindings';
const environments = ['development', 'staging', 'production', 'test', 'shared', 'default'];
const key = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
export type ProjectBinding = {
  id: string;
  organizationId: string;
  environments: string[];
  active: boolean;
  revision: number;
};
const fail = (message: string, status = 400): never => {
  throw new IdentityError('PROJECT_BINDING', message, status);
};
export const isProjectBindingAction = (action: unknown) =>
  action === 'project-binding-list' || action === 'project-binding-set';

/** The native registry is an additional mandatory ceiling. Host configuration remains the maximum authority.
 * IDs are reserved to one organization even when disabled; no implicit cross-org ownership transfer. */
export async function activeProjectBindings(
  tx: IdentityStore,
  realm: string,
  organizationIds: readonly string[],
) {
  const rows = (await tx.list<ProjectBinding>(realm, collection)).filter(
    (row) => row.active && organizationIds.includes(row.organizationId),
  );
  if (rows.length > 200) return fail('Project binding inventory exceeds bound', 503);
  return rows.sort((a, b) => a.id.localeCompare(b.id));
}
export async function projectBindingOperation(input: {
  tx: IdentityStore;
  realm: string;
  organizationId: string;
  actor: string;
  allowedProjects: readonly string[];
  op: Record<string, unknown>;
  now: number;
}) {
  const { tx, realm, organizationId, actor, allowedProjects, op, now } = input;
  if (op.action === 'project-binding-list') {
    if (Object.keys(op).length !== 1) return fail('Invalid project binding list fields');
    const rows = (await tx.list<ProjectBinding>(realm, collection)).filter(
      (row) => row.organizationId === organizationId && allowedProjects.includes(row.id),
    );
    if (rows.length > 100) return fail('Project binding inventory exceeds bound', 503);
    return { items: rows.sort((a, b) => a.id.localeCompare(b.id)) };
  }
  if (
    op.action !== 'project-binding-set' ||
    Object.keys(op).length !== 6 ||
    !['action', 'projectId', 'environments', 'active', 'revision', 'ceiling'].every((field) =>
      Object.hasOwn(op, field),
    )
  )
    return fail('Invalid project binding fields');
  const { projectId, environments: scopes, active, revision, ceiling } = op;
  if (typeof projectId !== 'string' || !key.test(projectId) || !allowedProjects.includes(projectId))
    return fail('Project outside host binding ceiling', 403);
  if (
    typeof active !== 'boolean' ||
    typeof revision !== 'number' ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !Array.isArray(scopes) ||
    !scopes.length ||
    scopes.some((scope) => typeof scope !== 'string' || !environments.includes(scope)) ||
    new Set(scopes).size !== scopes.length ||
    !Array.isArray(ceiling) ||
    !ceiling.length ||
    ceiling.some((scope) => typeof scope !== 'string' || !environments.includes(scope)) ||
    scopes.some((scope) => !ceiling.includes(scope))
  )
    return fail('Invalid project environment ceiling');
  const previous = await tx.get<ProjectBinding>(realm, collection, projectId);
  if (previous && previous.organizationId !== organizationId)
    return fail('Project belongs to another organization', 409);
  if (revision !== (previous?.revision ?? 0)) return fail('Project binding changed', 409);
  const updated: ProjectBinding = {
    id: projectId,
    organizationId,
    environments: scopes,
    active,
    revision: revision + 1,
  };
  await tx.put(realm, collection, updated);
  await tx.put(realm, 'organization-admin-audit', {
    id: randomUUID(),
    organizationId,
    actor,
    action: active ? 'project-binding-enabled' : 'project-binding-disabled',
    target: projectId,
    at: now,
    ...organizationAuditCorrelation(),
  });
  return updated;
}
