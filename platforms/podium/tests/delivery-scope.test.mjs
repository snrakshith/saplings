import assert from 'node:assert/strict';
import test from 'node:test';
import { operatorMayAccess } from '../dist/server/middleware/operator-policy.js';
import { resourcePermission } from '../dist/server/middleware/native-resource-policy.js';
const grant = { id: 'viewer', role: 'viewer', projects: ['alpha'], projectEnvironments: { alpha: ['staging'] } };
const path = '/projects/alpha/tenants/one/environments/staging/delivery-platform';
test('delivery discovery is read-only and scoped', () => {
  assert.equal(operatorMayAccess(grant, 'GET', path), true);
  assert.equal(operatorMayAccess(grant, 'POST', path), false);
  assert.equal(operatorMayAccess(grant, 'GET', path.replace('alpha', 'beta')), false);
  assert.equal(operatorMayAccess(grant, 'GET', path.replace('staging', 'production')), false);
  assert.equal(operatorMayAccess(grant, 'GET', path + '/unexpected'), false);
  assert.equal(operatorMayAccess({...grant, machinePrincipal: true}, 'GET', path), false);
  assert.equal(operatorMayAccess({...grant, id: 'emergency:test'}, 'GET', path), false);
  assert.deepEqual(resourcePermission('GET', path), { project: 'alpha', permission: 'applications:read' });
});
