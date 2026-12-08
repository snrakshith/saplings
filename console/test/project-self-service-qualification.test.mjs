import assert from 'node:assert/strict';
import {test} from 'node:test';
import {qualifyExistingSource} from '../dist/server/projects/provisioning/qualification.js';
import {projectProvisioningHost} from '../dist/server/projects/provisioning/host.js';
const files=[{path:'package.json',content:'{}'},{path:'.github/workflows/ci.yml',content:'name: ci\npermissions: read-all\njobs:\n  build:\n    steps:\n      - uses: actions/checkout@'+'a'.repeat(40)+'\n'}];
test('existing pinned workflow qualifies local preflight without altering bytes',()=>assert.deepEqual(qualifyExistingSource(files).blockers,[]));
test('preflight rejects unpinned actions and secret files without revealing credentials',()=>{
 const secret='ghp_'+'x'.repeat(35);
 const result=qualifyExistingSource([{path:'package.json',content:'{}'},{path:'.env',content:secret},{path:'.github/workflows/ci.yml',content:'jobs:\n  build:\n    steps:\n      - uses: actions/checkout@v4\n'}]);
 assert.ok(result.blockers.length>=3);assert.ok(!JSON.stringify(result).includes(secret));
});
test('live host defaults disabled and refuses missing approval',()=>{
 assert.equal(projectProvisioningHost({}).provider,undefined);
 assert.throws(()=>projectProvisioningHost({SAPLINGS_CONSOLE_LIVE_PROJECT_PROVISIONING:'1'}),/sandbox approval/);
 assert.throws(()=>projectProvisioningHost({SAPLINGS_CONSOLE_LIVE_PROJECT_PROVISIONING:'1',SAPLINGS_CONSOLE_PROJECT_SANDBOX_APPROVED:'1'}),/key file/);
});

import {codeownerBlockers} from '../dist/server/projects/provisioning/qualification.js';
test('ownership policy uses GitHub precedence and never mutates existing assets',()=>{
 const base=[{path:'CODEOWNERS',content:'* @example-org/team\n'}];
 assert.deepEqual(codeownerBlockers(base,true),[]);
 assert.ok(codeownerBlockers([],true).length);
 assert.deepEqual(codeownerBlockers([],false),[]);
 assert.ok(codeownerBlockers([...base,{path:'.github/CODEOWNERS',content:'# no owners'}],true).length);
 assert.equal(base[0].content,'* @example-org/team\n');
});
test('mandatory workflow preflight rejects malformed, duplicate, unpinned and overprivileged policies',()=>{
 for(const content of ['jobs: [','permissions: read-all\npermissions: write-all\njobs: {}','permissions: write-all\njobs:\n  build:\n    steps: []','permissions: read-all\njobs:\n  build:\n    permissions: write-all\n    steps: []','permissions: read-all\njobs:\n  build:\n    steps:\n      - uses: docker://example/image:latest']){
  assert.ok(qualifyExistingSource([{path:'package.json',content:'{}'},{path:'.github/workflows/ci.yml',content}]).blockers.length);
 }
});
