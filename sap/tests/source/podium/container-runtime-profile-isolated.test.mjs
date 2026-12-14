import test from 'node:test';
import assert from 'node:assert/strict';
import {containerRuntimeProfile,eksAutoscalingPolicy} from '../dist/server/flow/container-runtime-profile.js';
const target={runtime:'node',port:8080,healthPath:'/health',name:'api',namespace:'pd-example',resourceIdentity:'resource',operationIdentity:'op',replicas:2,maxReplicas:5};
test('node and SSR profiles emit bounded server environment and readiness',()=>{
 const node=containerRuntimeProfile(target),ssr=containerRuntimeProfile({...target,runtime:'ssr'});
 assert.deepEqual(node.environment,[{name:'NODE_ENV',value:'production'},{name:'PORT',value:'8080'},{name:'HOST',value:'0.0.0.0'}]);
 assert.equal(ssr.environment.at(-1).name,'HOSTNAME');assert.equal(ssr.startPeriod,60);assert.equal(node.startPeriod,30);
 assert.equal(ssr.startupProbe.failureThreshold,12);assert.equal(node.startupProbe.failureThreshold,6);
 assert.equal(node.startupProbe.httpGet.port,8080);assert.equal(node.startupProbe.httpGet.path,'/health');
 assert.equal(containerRuntimeProfile({...target,runtime:'container'}),null);assert.throws(()=>containerRuntimeProfile({...target,runtime:'unknown'}));
});
test('EKS HPA profile preserves namespace, target identity and bounded CPU policy',()=>{
 const hpa=eksAutoscalingPolicy(target,65);
 assert.equal(hpa.metadata.namespace,target.namespace);assert.equal(hpa.metadata.labels['saplings.io/flow-operation'],target.operationIdentity);
 assert.deepEqual(hpa.spec.scaleTargetRef,{apiVersion:'apps/v1',kind:'Deployment',name:'api'});
 assert.equal(hpa.spec.minReplicas,2);assert.equal(hpa.spec.maxReplicas,5);assert.equal(hpa.spec.metrics[0].resource.target.averageUtilization,65);
 assert.throws(()=>eksAutoscalingPolicy(target,91));assert.throws(()=>eksAutoscalingPolicy({...target,maxReplicas:2},65));
});
