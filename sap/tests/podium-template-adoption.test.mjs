import test from 'node:test';
import assert from 'node:assert/strict';
import {listTemplates,templateRequest} from '../server/modules/podium/templates.ts';
import {reviewEvidence,snapshotEvidence,verifyReviewEvidence} from '../shared/podium/templates/review-evidence.mjs';
import {canonicalWizardDigest} from '../shared/podium/templates/wizard-binding.mjs';
test('original catalog search and request validation, no generation side effects',()=>{
 assert.equal(listTemplates().length,3);
 assert.equal(listTemplates('mobile')[0].id,'mobile-saas');
 assert.equal(listTemplates('missing').length,0);
 assert.equal(listTemplates()[0].schema.name.required,true);
 assert.deepEqual(templateRequest('mobile-saas',{name:'demo-app',foundation:'local'}),{mode:'validation-only',request:{tool:'create_category_application',arguments:{name:'demo-app',category:'mobile-saas',foundation:'local'}},generationEnabled:false});
 for(const input of [{name:'../bad'},{name:'ok',foundation:'starter'},{name:'ok',extra:true}])assert.throws(()=>templateRequest('mobile-saas',input));
 assert.throws(()=>templateRequest('unknown',{name:'ok'}));
});
test('original review provenance and canonical digest fence',()=>{
 const plan={files:[{path:'package.json',content:'{"engines":{"node":">=22"}}'}],commands:[],notes:[]};
 const evidence=reviewEvidence(plan,'mobile-saas',snapshotEvidence({sourceCommit:'a'.repeat(40),packages:[]}),[],{roots:[],nodes:[],edges:[]});
 assert.deepEqual(verifyReviewEvidence(plan,'mobile-saas',evidence),evidence);
 assert.equal(canonicalWizardDigest(plan),evidence.planSha256);
 assert.throws(()=>verifyReviewEvidence({...plan,notes:['changed']},'mobile-saas',evidence));
});
