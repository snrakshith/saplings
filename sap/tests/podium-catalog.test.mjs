import test from 'node:test';import assert from 'node:assert/strict';
import {projectInput,componentInput} from '../server/modules/podium/catalog.ts';
import {isEnvironment} from '../shared/podium/environments.ts';
test('original Podium environment and component input constraints',()=>{
 assert.equal(isEnvironment('test'),true);assert.equal(isEnvironment('unknown'),false);
 assert.equal(projectInput({id:'demo',name:'Demo',environments:['development','development']}),null);
 assert.deepEqual(projectInput({id:'demo',name:' Demo ',environments:['development','test']}),{id:'demo',name:'Demo',environments:['development','test']});
 const c={id:'api',name:'api',kind:'service',owner:'team',documentation:'https://example.invalid/docs',version:'1.2.3'};
 assert.equal(componentInput(c).kind,'service');assert.equal(componentInput({...c,documentation:'http://example.invalid'}),null);assert.equal(componentInput({...c,documentation:'https://user@example.invalid'}),null);assert.equal(componentInput({...c,kind:'unknown'}),null);
});
