import test from 'node:test';
import assert from 'node:assert/strict';
import {can,canResource,ownsRecord,employeePublicFields,domainFor,actorClaims,extractReferences,registry,legacyFields,businessInput,type Actor} from './foundation-policy.js';
const actor:Actor={sub:'11111111-1111-4111-8111-111111111111',org:'22222222-2222-4222-8222-222222222222',role:'editor',grants:{crm:'write',support:'read'}};
test('default deny, explicit domain grants and role ceilings',()=>{
 assert.equal(can(actor,'crm','write'),true);assert.equal(can(actor,'support','read'),true);assert.equal(can(actor,'support','write'),false);assert.equal(can(actor,'hrms','read'),false);assert.equal(can({...actor,role:'viewer'},'crm','write'),false);assert.equal(can({...actor,role:'unknown'},'crm','read'),false);assert.equal(can({...actor,role:'admin'},undefined,'read'),false);assert.equal(can(actor,'toString','read'),false);
});
test('verified token requires UUID subject and organization plus expiry',()=>{
 assert.equal(actorClaims.safeParse({sub:actor.sub,org:actor.org,exp:123}).success,true);assert.equal(actorClaims.safeParse({sub:actor.sub,org:'other'}).success,false);
});
test('resource ownership and canonical reference validation',()=>{
 assert.equal(domainFor('employees'),'hrms');assert.equal(domainFor('resource_assignments'),'wfm');assert.equal(domainFor('tickets'),'support');assert.equal(domainFor('__proto__'),undefined);
 assert.ok(Object.keys(legacyFields).every(r=>Object.hasOwn(registry,r)));
 assert.deepEqual(extractReferences('leads',{contactId:actor.sub}),[{resource:'contacts',id:actor.sub}]);
 assert.throws(()=>extractReferences('leads',{contactId:{ne:'x'}}));
 assert.equal(businessInput.safeParse({name:'x',organizationId:actor.org}).success,false);
});

test('sensitive HR resources require explicit additional grant',()=>{
 const hr:Actor={...actor,grants:{hrms:'write'}};
 assert.equal(canResource(hr,'employees','write'),true);
 assert.equal(canResource(hr,'performance_reviews','read'),false);
 assert.equal(canResource({...hr,grants:{...hr.grants,'hrms-private':'read'}},'performance_reviews','write'),false);
 assert.equal(canResource({...hr,grants:{...hr.grants,'hrms-private':'write'}},'performance_reviews','write'),true);
});

test('ownership and restricted HR projection',()=>{
 assert.equal(ownsRecord(actor,'contacts',actor.sub,'write'),true);
 assert.equal(ownsRecord(actor,'contacts',actor.org,'read'),false);
 assert.equal(ownsRecord({...actor,grants:{crm:'write','crm-all':'read'}},'contacts',actor.org,'read'),true);
 assert.equal(ownsRecord({...actor,grants:{crm:'write','crm-all':'read'}},'contacts',actor.org,'write'),false);
 assert.deepEqual(employeePublicFields({name:'A',email:'private',salary:123,department:'Engineering'}),{name:'A',department:'Engineering'});
 assert.equal(canResource({...actor,grants:{presales:'read'}},'quotes','read'),true);
 assert.equal(canResource({...actor,grants:{presales:'read'}},'contacts','read'),false);
});

test('plan entitlement gates even administrators and private subgrants',()=>{
 const member={...actor,role:'admin',enabledDomains:['lms','hrms']};
 assert.equal(can(member,'lms','read'),true);assert.equal(can(member,'crm','read'),false);assert.equal(can(member,'hrms-private','write'),true);
 assert.equal(canResource(member,'tickets','read'),false);
});

test('administrators cannot authorize unknown domains and malformed grants fail closed',()=>{assert.equal(can({...actor,role:'admin'},'unknown','read'),false);assert.equal(can({...actor,role:'admin'},'__proto__','write'),false);assert.equal(can({...actor,grants:null as any},'crm','read'),false);});
