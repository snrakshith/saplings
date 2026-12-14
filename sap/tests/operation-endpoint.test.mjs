import test from 'node:test';
import assert from 'node:assert/strict';
import {operationEndpoint} from '../shared/operation-endpoint.ts';
test('operations are bound to the selected route and fixed query scope',()=>{
 assert.equal(operationEndpoint('/pigeon/delivery','/pigeon/delivery'),true);
 assert.equal(operationEndpoint('/pigeon/delivery','/pigeon/delivery/cancel'),false);
 assert.equal(operationEndpoint('/pulse/operations?projectId=demo&environment=development','/pulse/operations?projectId=demo&environment=development'),true);
 assert.equal(operationEndpoint('/pulse/operations?projectId=demo&environment=development','/pulse/operations?projectId=other&environment=development'),false);
 const template='/pigeon/services/:id/templates';
 assert.equal(operationEndpoint(template,'/pigeon/services/service-1/templates'),true);
 for(const path of ['/pigeon/services/:id/templates','/pigeon/services/service-1/templates/save','/pigeon/services/../templates','/pigeon/services/%2e%2e/templates','/pigeon/services/x%2Fy/templates','/pigeon/services/x/templates?x=y','/pigeon/services/x/templates#y','/pigeon/services//templates'])assert.equal(operationEndpoint(template,path),false,path);
});
