import test from 'node:test';import assert from 'node:assert/strict';import {verifyExternalReferences} from './foundation-external-references.js';
const id='11111111-1111-4111-8111-111111111111',org='22222222-2222-4222-8222-222222222222';
test('cross-store references are fixed-route, tenant checked, and fail closed',async()=>{
 await verifyExternalReferences({contentId:id},org,'Bearer token',async(url,options)=>{assert.equal(url,'http://127.0.0.1:5106/api/workspace/references/'+id);assert.equal(options?.redirect,'error');return Response.json({id,organizationId:org});});
 await assert.rejects(verifyExternalReferences({contentId:id},org,'Bearer token',async()=>Response.json({id,organizationId:id})));
 await assert.rejects(verifyExternalReferences({lmsCourseId:'https://example.invalid'},org,'Bearer token',async()=>{throw Error('must not fetch');}));
 await assert.rejects(verifyExternalReferences({formId:'aaaaaaaaaaaaaaaaaaaaaaaa'},org,undefined));
});
