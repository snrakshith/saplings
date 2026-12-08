import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createSourceArchive,loadSnapshot} from '@saplings/mcp';
import {createTemplateSource,canonicalFiles,validateInput,sourceProvenance} from '../dist/server/projects/provisioning/preview.js';
const base={id:'reuse-example',name:'Example',category:'mobile-saas',foundation:'local',owner:'example-org',repository:'reuse-example',visibility:'private'};
test('shared schema trims metadata and rejects unknown fields, controls and public mode',()=>{
 assert.equal(validateInput({...base,description:'  Project metadata  '},['example-org']).description,'Project metadata');
 for(const input of [{...base,description:'bad\ncontrol'},{...base,path:'../'},{...base,visibility:'public'}])assert.throws(()=>validateInput(input,['example-org']));
});
test('existing MCP archive is byte deterministic and review binds exact generated package and asset metadata',()=>{
 const snapshot=loadSnapshot();
 const result=createTemplateSource(base,snapshot);
 assert.equal(result.provenance.archiveSha256,createSourceArchive({files:result.files}).sha256);
 assert.match(result.provenance.assetDigest,/^[a-f0-9]{64}$/);
 assert.equal(result.provenance.fileMode,'100644');
 assert.throws(()=>canonicalFiles([{path:'file',content:'x',mode:'120000'}]));
 const bad=sourceProvenance(base,snapshot,[{path:'package.json',content:JSON.stringify({dependencies:{'@saplings/sdk':'workspace:*'}})}]);
 assert.ok(bad.blockers.length);
});
