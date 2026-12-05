import type { ActorContext } from '@saplings/sdk';

type Action = 'read' | 'create' | 'update' | 'delete';

function metadataPolicy(section: string, fields: string[], required: string[]) {
  return {
    read: ['name', 'createdAt', 'updatedAt'],
    write: fields,
    required,
    authorize: (ctx: ActorContext, action: Action) =>
      ctx.permissions?.includes(
        'console:' + section + ':' + (action === 'read' ? 'read' : 'write'),
      ) === true,
  };
}

/** Explicit production row and field policies for the fixed console metadata routes. */
export const consoleDomainPolicies = {
  'notification-templates': metadataPolicy(
    'notification-templates',
    ['name', 'body'],
    ['name', 'body'],
  ),
  'integration-settings': metadataPolicy('integration-inventory', ['name'], ['name']),
  vulnerabilities: {
    read: ['title', 'severity', 'status', 'createdAt', 'updatedAt'],
    write: ['status'],
    authorize: (ctx: ActorContext, action: Action) =>
      (action === 'read' && ctx.permissions?.includes('console:security-findings:read') === true) ||
      (action === 'update' &&
        ctx.permissions?.includes('console:security-findings:write') === true),
  },
};
