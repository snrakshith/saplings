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

test('website mutations require explicit scoped roles',()=>{
 const website = path + '/websites';
 assert.equal(operatorMayAccess(grant,'GET',website),true);
 assert.equal(operatorMayAccess(grant,'POST',website),false);
 assert.equal(operatorMayAccess({...grant,role:'editor'},'POST',website),true);
 const approval = website + '/00000000-0000-0000-0000-000000000000/approve';
 assert.equal(operatorMayAccess({...grant,role:'editor'},'POST',approval),false);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',approval),true);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',approval.replace('staging','production')),false);
 assert.deepEqual(resourcePermission('POST',approval),{project:'alpha',permission:'applications:write'});
});

test('release timeline is read only and scoped',()=>{
 const history=path+'/websites/00000000-0000-0000-0000-000000000000/history';
 assert.equal(operatorMayAccess(grant,'GET',history),true);
 assert.equal(operatorMayAccess(grant,'POST',history),false);
 assert.equal(operatorMayAccess(grant,'GET',history.replace('staging','production')),false);
 assert.equal(operatorMayAccess({...grant,machinePrincipal:true},'GET',history),false);
 assert.deepEqual(resourcePermission('GET',history),{project:'alpha',permission:'applications:read'});
});

test('origin release selection is operator-only with scoped native permissions',()=>{
 const selection=path+'/websites/00000000-0000-0000-0000-000000000000/select';
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',selection),true);
 assert.equal(operatorMayAccess({...grant,role:'editor'},'POST',selection),false);
 assert.equal(operatorMayAccess(grant,'GET',selection),false);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',selection.replace('staging','production')),false);
 assert.deepEqual(resourcePermission('POST',selection),{project:'alpha',permission:'applications:write'});
});

test('preview retirement is operator-only, scoped and MFA-policy compatible',()=>{
 const preview=path+'/websites/previews/pr-19';
 assert.equal(operatorMayAccess(grant,'GET',preview),true);
 assert.equal(operatorMayAccess(grant,'POST',preview+'/retire'),false);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',preview+'/retire'),true);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',preview.replace('staging','production')+'/retire'),false);
 assert.deepEqual(resourcePermission('POST',preview+'/retire'),{project:'alpha',permission:'applications:write'});
});
