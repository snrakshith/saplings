import type { ActorContext } from '@saplings/sdk';

type Action = 'read' | 'create' | 'update' | 'delete';

function metadataPolicy(section: string, fields: string[], required: string[]) {
  return {
    read: ['name', 'provider', 'createdAt', 'updatedAt', 'revision'],
    write: fields,
    required,
    authorize: (ctx: ActorContext, action: Action) =>
      ctx.permissions?.includes(
        'console:' + section + ':' + (action === 'read' ? 'read' : 'write'),
      ) === true,
  };
}

function exportPolicy(collection: string) {
  return {
    read: ['name', 'status', 'createdAt', 'updatedAt'],
    write: [],
    authorize: (ctx: ActorContext, action: Action) =>
      action === 'read' &&
      ctx.permissions?.includes('data:export') === true &&
      ctx.permissions?.includes(collection + ':read') === true,
  };
}

/** Explicit production row and field policies for the fixed console metadata routes. */
export const consoleDomainPolicies = {
  organizations: exportPolicy('organizations'),
  workspaces: exportPolicy('workspaces'),
  projects: exportPolicy('projects'),
  teams: exportPolicy('teams'),
  'notification-templates': metadataPolicy(
    'notification-templates',
    ['name', 'body'],
    ['name', 'body'],
  ),
  'integration-settings': metadataPolicy('integration-inventory', ['name', 'provider'], ['name']),
  vulnerabilities: {
    read: ['title', 'severity', 'status', 'createdAt', 'updatedAt'],
    write: ['status'],
    authorize: (ctx: ActorContext, action: Action) =>
      (action === 'read' && ctx.permissions?.includes('console:security-findings:read') === true) ||
      (action === 'update' &&
        ctx.permissions?.includes('console:security-findings:write') === true),
  },
};
