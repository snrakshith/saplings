// Preserved original contract regression; legacy architecture assertions are reference evidence only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {safeProxyPath,readiness,scopedEnvironment} from '../server/modules/siza/_source/shared/release-policy.mjs';
test('gateway rejects encoded traversal and keeps normal query parameters',()=>{
 for(const path of ['/business-suite/api/../internal','/business-suite/api/%2e%2e/internal','/x/%2f','/x/%252e','/x/%5c','/x/%00','/x/%zz'])assert.equal(safeProxyPath(path),false,path);
 assert.equal(safeProxyPath('/business-suite/api/integrations/receipts?q=a%2Fb'),true);
});
test('readiness fails if process, health probe or UI is unavailable',()=>{
 const input={expected:['lms','cms'],running:['lms','cms'],probes:{lms:true,cms:true},uiBuilt:true};
 assert.equal(readiness(input).ready,true);
 assert.equal(readiness({...input,running:['lms']}).ready,false);
 assert.equal(readiness({...input,probes:{lms:true,cms:false}}).ready,false);
 assert.equal(readiness({...input,uiBuilt:false}).ready,false);
});
test('domain environment strips other database and identity credentials',()=>{
 const env={SIZA_LMS_DATABASE_URL:'lms',SIZA_CMS_DATABASE_URL:'cms',DATABASE_URL:'global',SIZA_IDENTITY_SECRET:'identity',SIZA_EVENT_KEY_LMS:'lms-key',SIZA_EVENT_KEY_CMS:'cms-key'};
 const result=scopedEnvironment(env,'lms',['DATABASE_URL']);
 assert.deepEqual(result,{DATABASE_URL:'lms',SIZA_EVENT_KEY_LMS:'lms-key'});
 assert.equal(scopedEnvironment(env,'cms',['DATABASE_URL']).DATABASE_URL,'cms');
});
