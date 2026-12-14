import { InputError } from '../input.js';
import { operatorMayAccess, type ConsoleGrant } from '../middleware/operator-policy.js';
import { environments } from '../../environments.js';

const key = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

export function accessPreview(grant: ConsoleGrant, query: Record<string, unknown>) {
  const { project, tenant, environment } = query;
  if (
    typeof project !== 'string' ||
    !key.test(project) ||
    typeof tenant !== 'string' ||
    !key.test(tenant) ||
    typeof environment !== 'string' ||
    ![...environments, 'default'].includes(environment)
  )
    throw new InputError('Select a valid project, tenant and environment.');
  const path = '/projects/' + project + '/tenants/' + tenant;
  const draft = path + '/environments/' + environment + '/platform';
  const checks = [
    ['Read tenant draft', 'GET', path],
    ['Edit shared tenant draft', 'PUT', path],
    ['Discover runtime targets', 'GET', path + '/services/targets'],
    ['Read runtime health', 'GET', path + '/services/operations/health'],
    ['Request runtime mutation', 'POST', path + '/services/operations/jobs'],
    ...(environment === 'default'
      ? []
      : [
          ['Read environment draft', 'GET', draft],
          ['Edit environment draft', 'PUT', draft],
          ['Request or decide platform review', 'POST', draft + '/review'],
        ]),
  ];
  return {
    role: grant.role,
    project,
    tenant,
    environment,
    checks: checks.map(([label, method, route]) => ({
      label,
      allowed: operatorMayAccess(grant, method, route, environment),
    })),
  };
}
