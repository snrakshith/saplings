import assert from 'node:assert/strict';
import test from 'node:test';
import { operatorMayAccess } from '../dist/server/middleware/operator-policy.js';
import { resourcePermission,nativeResourceAllowed } from '../dist/server/middleware/native-resource-policy.js';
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

test('admin-shaped machine and emergency principals cannot bypass delivery boundary',()=>{
 assert.equal(operatorMayAccess({...grant,role:'admin',machinePrincipal:true},'GET',path),false);
 assert.equal(operatorMayAccess({...grant,role:'admin',id:'emergency:fixture'},'POST',path+'/websites'),false);
 assert.equal(operatorMayAccess({...grant,role:'admin'},'GET',path),true);
});
test('native membership decision uses requested delivery environment rather than shared grant',async()=>{
 const actor={...grant,organizationEnforced:true,platformOrganizations:[{id:'org',name:'Org',role:'member',projects:['alpha']}],environments:['staging']};
 const calls=[],enterprise={organizationAdminEnabled:true,async organizationOperation(auth,org,operation,projects){calls.push({auth,org,operation,projects});return {status:200,data:{allowed:true}};}};
 assert.equal(await nativeResourceAllowed(enterprise,actor,'Bearer fixture','GET',path),true);
 assert.deepEqual(calls[0].projects,['alpha']);assert.equal(calls[0].operation.permission,'applications:read');
 assert.equal(await nativeResourceAllowed(enterprise,actor,'Bearer fixture','GET',path.replace('staging','production')),false);
 assert.equal(await nativeResourceAllowed(enterprise,{...actor,role:'admin',machinePrincipal:true},'Bearer fixture','GET',path),false);
 assert.equal(await nativeResourceAllowed({...enterprise,async organizationOperation(){return {status:200,data:{allowed:false}};}},actor,'Bearer fixture','GET',path),false);
});

test('PostgreSQL health observation is read-only and scoped to Altair',()=>{
 const health=path+'/runtime/altair/00000000-0000-0000-0000-000000000000/health';
 assert.equal(operatorMayAccess(grant,'GET',health),true);
 assert.equal(operatorMayAccess(grant,'GET',health.replace('/altair/','/flow/')),false);
 assert.equal(operatorMayAccess(grant,'GET',health.replace('staging','production')),false);
 assert.equal(operatorMayAccess({...grant,machinePrincipal:true},'GET',health),false);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',health),false);
 assert.deepEqual(resourcePermission('GET',health),{project:'alpha',permission:'applications:read'});
});

test('provider reconciliation requires operator mutation permission in exact scope',()=>{
 const reconcile=path+'/runtime/altair/00000000-0000-0000-0000-000000000000/reconcile';
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',reconcile),true);
 assert.equal(operatorMayAccess(grant,'POST',reconcile),false);
 assert.equal(operatorMayAccess({...grant,role:'editor'},'POST',reconcile),false);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',reconcile.replace('/altair/','/flow/')),true);
 assert.equal(operatorMayAccess({...grant,role:'operator',machinePrincipal:true},'POST',reconcile),false);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',reconcile.replace('/altair/','/invalid/')),false);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',reconcile.replace('staging','production')),false);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'GET',reconcile),false);
 assert.deepEqual(resourcePermission('POST',reconcile),{project:'alpha',permission:'applications:write'});
 assert.deepEqual(resourcePermission('GET',reconcile.replace('/reconcile','/health')),{project:'alpha',permission:'applications:read'});
});

test('direct operation detail is read only, scope-bound and requires a canonical UUID',()=>{
 const detail=path+'/runtime/flow/00000000-0000-0000-0000-000000000000';
 assert.equal(operatorMayAccess(grant,'GET',detail),true);
 assert.equal(operatorMayAccess(grant,'GET',detail.replace('/flow/','/altair/')),true);
 assert.equal(operatorMayAccess(grant,'GET',detail.replace('alpha','beta')),false);
 assert.equal(operatorMayAccess(grant,'GET',detail.replace('staging','production')),false);
 assert.equal(operatorMayAccess({...grant,machinePrincipal:true},'GET',detail),false);
 assert.equal(operatorMayAccess({...grant,role:'editor'},'POST',detail),false);
 assert.equal(operatorMayAccess(grant,'GET',detail.replace(/00000000-.+$/,'-'.repeat(36))),false);
 assert.deepEqual(resourcePermission('GET',detail),{project:'alpha',permission:'applications:read'});
});

test('dashboard is read-only, scoped and denied to machine principals',()=>{
 const dashboard=path+'/runtime/altair/dashboard';
 assert.equal(operatorMayAccess(grant,'GET',dashboard),true);
 assert.equal(operatorMayAccess(grant,'GET',dashboard.replace('alpha','beta')),false);
 assert.equal(operatorMayAccess(grant,'GET',dashboard.replace('staging','production')),false);
 assert.equal(operatorMayAccess({...grant,machinePrincipal:true},'GET',dashboard),false);
 assert.equal(operatorMayAccess({...grant,role:'editor'},'POST',dashboard),false);
 assert.deepEqual(resourcePermission('GET',dashboard),{project:'alpha',permission:'applications:read'});
});

test('mobile project profiles are Flow-only scoped read and editor creation',()=>{
 const profiles=path+'/runtime/flow/profiles';
 assert.equal(operatorMayAccess(grant,'GET',profiles),true);
 assert.equal(operatorMayAccess(grant,'POST',profiles),false);
 assert.equal(operatorMayAccess({...grant,role:'editor'},'POST',profiles),true);
 assert.equal(operatorMayAccess({...grant,role:'editor'},'POST',profiles.replace('/flow/','/altair/')),false);
 assert.equal(operatorMayAccess(grant,'GET',profiles.replace('staging','production')),false);
 assert.equal(operatorMayAccess({...grant,machinePrincipal:true},'GET',profiles),false);
 assert.deepEqual(resourcePermission('POST',profiles),{project:'alpha',permission:'applications:write'});
});

test('direct release details require scoped read permission and canonical UUID',()=>{
 const detail=path+'/websites/00000000-0000-0000-0000-000000000001';
 assert.equal(operatorMayAccess(grant,'GET',detail),true);
 assert.equal(operatorMayAccess(grant,'GET',detail.replace('alpha','beta')),false);
 assert.equal(operatorMayAccess(grant,'GET',detail.replace('staging','production')),false);
 assert.equal(operatorMayAccess({...grant,machinePrincipal:true},'GET',detail),false);
 assert.equal(operatorMayAccess({...grant,role:'editor'},'POST',detail),false);
 assert.equal(operatorMayAccess(grant,'GET',detail.replace(/00000000-.+$/,'-'.repeat(36))),false);
 assert.deepEqual(resourcePermission('GET',detail),{project:'alpha',permission:'applications:read'});
});

test('all delivery mutations require step-up, including profiles and reconciliation',async()=>{
 const {deliveryMutationRequiresMfa,deliveryReadAuthorization}=await import('../dist/server/middleware/delivery-access-policy.js');
 for(const suffix of ['/runtime/flow/profiles','/runtime/altair/00000000-0000-0000-0000-000000000001/reconcile','/websites/domains','/websites/previews/pr-1/retire']){
  assert.equal(deliveryMutationRequiresMfa('POST',path+suffix),true);
  assert.equal(deliveryMutationRequiresMfa('GET',path+suffix),false);
 }
 const actor={...grant,id:'sso:fixture'};
 assert.equal(deliveryReadAuthorization(actor,'GET',path,'Bearer fixture',undefined),'Bearer fixture');
 assert.equal(deliveryReadAuthorization(actor,'POST',path,'Bearer fixture',undefined),undefined);
 assert.equal(deliveryReadAuthorization({...actor,machinePrincipal:true},'GET',path,'Bearer fixture',undefined),undefined);
 assert.equal(deliveryReadAuthorization(actor,'GET','/projects','Bearer fixture',undefined),undefined);
 assert.equal(deliveryReadAuthorization(actor,'POST',path,undefined,'Bearer browser'),'Bearer browser');
});

test('provider observation routes are scoped read-only and require native project read',()=>{
 const observation=path+'/runtime/flow/observations';
 assert.equal(operatorMayAccess(grant,'GET',observation),true);
 assert.equal(operatorMayAccess(grant,'GET',observation.replace('alpha','beta')),false);
 assert.equal(operatorMayAccess(grant,'GET',observation.replace('staging','production')),false);
 assert.equal(operatorMayAccess({...grant,machinePrincipal:true},'GET',observation),false);
 assert.equal(operatorMayAccess({...grant,role:'editor'},'POST',observation),false);
 assert.deepEqual(resourcePermission('GET',observation),{project:'alpha',permission:'applications:read'});
});

test('operation diagnostics require canonical scope and read privilege',()=>{
 const diagnostics=path+'/runtime/altair/00000000-0000-0000-0000-000000000001/diagnostics';
 assert.equal(operatorMayAccess(grant,'GET',diagnostics),true);
 assert.equal(operatorMayAccess(grant,'GET',diagnostics.replace('staging','production')),false);
 assert.equal(operatorMayAccess({...grant,machinePrincipal:true},'GET',diagnostics),false);
 assert.equal(operatorMayAccess({...grant,role:'operator'},'POST',diagnostics),false);
 assert.deepEqual(resourcePermission('GET',diagnostics),{project:'alpha',permission:'applications:read'});
});

test('T02 canonical delivery paths cannot skip identity or step-up checks',async()=>{
 const {isDeliveryPath,canonicalDeliveryPath,deliveryMutationRequiresMfa}=await import('../dist/server/middleware/delivery-access-policy.js');
 const admin={...grant,id:'sso:admin',role:'admin'};
 for(const variant of [path.replace('/projects/','/Projects/'),path.replace('/tenants/','/Tenants/'),path.replace('/delivery-platform','/Delivery-Platform'),path.replace('/one/','/%6fne/'),path+'/Websites']){
  assert.equal(isDeliveryPath(variant),true);
  assert.equal(canonicalDeliveryPath(variant),false);
  assert.equal(deliveryMutationRequiresMfa('POST',variant),true);
  assert.equal(operatorMayAccess(admin,'POST',variant),false);
  assert.equal(await nativeResourceAllowed(undefined,admin,undefined,'POST',variant),false);
 }
 assert.equal(canonicalDeliveryPath(path+'/websites/'),true);
 assert.equal(operatorMayAccess(admin,'GET',path),true);
 assert.equal(await nativeResourceAllowed(undefined,admin,undefined,'GET',path),true);
});
test('T02 organization-enforced delivery denies missing membership service, credentials and decisions',async()=>{
 const actor={...grant,id:'sso:fixture',organizationEnforced:true,platformOrganizations:[{id:'org',name:'Org',role:'member',projects:['alpha']}]};
 const allow={organizationAdminEnabled:true,async organizationOperation(){return {status:200,data:{allowed:true}};}};
 assert.equal(await nativeResourceAllowed(allow,actor,'Bearer fixture','GET',path),true);
 assert.equal(await nativeResourceAllowed(undefined,actor,'Bearer fixture','GET',path),false);
 assert.equal(await nativeResourceAllowed({...allow,organizationAdminEnabled:false},actor,'Bearer fixture','GET',path),false);
 assert.equal(await nativeResourceAllowed(allow,actor,undefined,'GET',path),false);
 assert.equal(await nativeResourceAllowed(allow,actor,'Bearer fixture','GET',path+'/unexpected'),false);
 for(const response of [{status:503,data:{allowed:true}},{status:200,data:{allowed:'true'}},{status:200,data:null}]){
  assert.equal(await nativeResourceAllowed({...allow,async organizationOperation(){return response;}},actor,'Bearer fixture','GET',path),false);
 }
 assert.equal(await nativeResourceAllowed({...allow,async organizationOperation(){throw Error('fixture unavailable');}},actor,'Bearer fixture','GET',path),false);
 assert.equal(await nativeResourceAllowed(undefined,grant,undefined,'GET',path),true);
});
