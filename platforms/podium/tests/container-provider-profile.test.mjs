import test from 'node:test';
import assert from 'node:assert/strict';
import {containerRuntimeProfile,eksAutoscalingPolicy} from '../dist/server/flow/container-runtime-profile.js';
import {fixedContainerTarget} from '../dist/server/flow/container-target.js';
import {createEcsRuntimeDriver} from '../dist/server/flow/ecs-container-driver.js';
import {createQualifiedEksRuntimeDriver,verifyEksServiceEndpoints} from '../dist/server/flow/eks-container-profile.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'},signal=new AbortController().signal;
const image='registry.example.org/team/app@sha256:'+'a'.repeat(64);
const op=target=>({id:'operation',status:'running',revision:3,requestedBy:'editor',approvedBy:'operator',plan:{kind:'container',name:'app',spec:{target,image,port:8080,healthPath:'/health',replicas:1,maxReplicas:1,cpu:512,memoryMiB:1024}}});
const input=target=>({scope,operation:op(target),signal,fence:'fixture'});
function ecsFixture(){
 const t=fixedContainerTarget(scope,op('ecs'),'ecs'),account='123456789012',region='us-east-1',prefix='arn:aws:ecs:'+region+':'+account+':',cluster=prefix+'cluster/cluster',service=prefix+'service/cluster/service',namespaceArn='arn:aws:servicediscovery:'+region+':'+account+':namespace/ns-fixture',executionRoleArn='arn:aws:iam::'+account+':role/execution';
 const binding={scope,name:'app',account,region,cluster:'cluster',service:'service',namespaceArn,executionRoleArn,discoveryName:'app',subnets:['subnet-12345678'],securityGroups:['sg-12345678']};
 let arn=prefix+'task-definition/old:1',definition=null,tags=[],writes=0,healthy=true,caller=account,probe=true;
 const host={bindings:[binding],async authorize(){return true;},async qualify(){return true;},async dispatch(_i,write){await write();return 'submitted';},async probe(i){assert.equal(i.hostname,'app');return probe;},
 async run(args){
 const [api,action]=args;
 if(api==='sts')return {Account:caller};
 if(action==='describe-services')return {services:[{serviceArn:service,clusterArn:cluster,status:'ACTIVE',schedulingStrategy:'REPLICA',launchType:'FARGATE',deploymentController:{type:'ECS'},networkConfiguration:{awsvpcConfiguration:{assignPublicIp:'DISABLED',subnets:binding.subnets,securityGroups:binding.securityGroups}},tags:[{key:'saplings:resource',value:t.resourceIdentity}],serviceConnectConfiguration:{enabled:true,namespace:namespaceArn,services:[{portName:'http',discoveryName:'app',clientAliases:[{port:8080,dnsName:'app'}]}]},taskDefinition:arn,desiredCount:1,runningCount:1,pendingCount:0,deployments:[{status:'PRIMARY',taskDefinition:arn,rolloutState:'COMPLETED',desiredCount:1,runningCount:1,pendingCount:0}]}],failures:[]};
 if(action==='register-task-definition'){writes++;const payload=JSON.parse(args[args.indexOf('--cli-input-json')+1]);tags=payload.tags;const {tags:_tags,...task}=payload;definition={...task,status:'ACTIVE',taskDefinitionArn:prefix+'task-definition/'+payload.family+':2'};return {taskDefinition:definition};}
 if(action==='describe-task-definition')return {taskDefinition:definition,tags};
 if(action==='update-service'){writes++;arn=args[args.indexOf('--task-definition')+1];return {};}
 if(action==='list-tasks')return {taskArns:[prefix+'task/cluster/fixture']};
 if(action==='describe-tasks')return {tasks:[{taskArn:prefix+'task/cluster/fixture',clusterArn:cluster,taskDefinitionArn:arn,lastStatus:'RUNNING',healthStatus:healthy?'HEALTHY':'UNHEALTHY',containers:[{name:'app',imageDigest:'sha256:'+t.digest,lastStatus:'RUNNING',healthStatus:'HEALTHY'}]}],failures:[]};
 throw Error('Unexpected ECS command');
 }};
 return {host,get writes(){return writes;},set healthy(v){healthy=v;},set caller(v){caller=v;},set probe(v){probe=v;}};
}
test('Fargate deploy registers exact task, updates only bound private service, verifies native task and endpoint health',async()=>{
 const f=ecsFixture(),driver=createEcsRuntimeDriver(f.host);
 assert.equal(await driver.execute(input('ecs')),'submitted');assert.equal(f.writes,2);
 assert.equal(await driver.observe(input('ecs')),'verified');
 f.healthy=false;assert.equal(await driver.observe(input('ecs')),'unknown');f.healthy=true;f.probe=false;assert.equal(await driver.observe(input('ecs')),'unknown');
 assert.equal(await driver.execute({...input('ecs'),scope:other}),'rejected-before-write');assert.equal(f.writes,2);
 f.caller='000000000000';await assert.rejects(driver.execute(input('ecs')));assert.equal(f.writes,2);
});
function eksFixture(){
 const t=fixedContainerTarget(scope,op('eks'),'eks'),uid='00000000-0000-0000-0000-000000000001';
 let stored=[],creates=0,ready=true,probe=true;
 const endpoints=()=>({items:[{kind:'EndpointSlice',metadata:{namespace:t.namespace,labels:{'kubernetes.io/service-name':'app'},ownerReferences:[{kind:'Service',name:'app',uid:'service-uid'}]},ports:[{name:'http',port:8080,protocol:'TCP'}],endpoints:[{conditions:{ready},targetRef:{kind:'Pod',namespace:t.namespace,uid:'pod-uid'},addresses:['10.0.0.1']}]}]});
 const host={bindings:[{scope,context:'fixture',namespaceUid:uid}],async authorize(){return true;},async qualify(){return true;},async dispatch(_i,write){await write();return 'submitted';},async probe(i){assert.equal(i.hostname,'app.'+t.namespace+'.svc.cluster.local');return probe;},
 async runner(args,stdin){
 if(args.includes('jsonpath={.metadata.uid}'))return {stdout:uid};
 if(args.includes('endpointslices.discovery.k8s.io'))return {stdout:JSON.stringify(endpoints())};
 if(args.includes('create')){if(!args.includes('--dry-run=server')){creates++;stored=JSON.parse(stdin).items.map(r=>({...r,metadata:{...r.metadata,uid:r.kind.toLowerCase()+'-uid',resourceVersion:'1',generation:1},spec:{...r.spec,...(r.kind==='Service'?{clusterIP:'10.0.0.10'}:{})},...(r.kind==='Deployment'?{status:{observedGeneration:1,readyReplicas:1,updatedReplicas:1,availableReplicas:1,conditions:[{type:'Available',status:'True'}]}}:{})}));}return {stdout:''};}
 const kind=args[args.indexOf('get')+1],record=stored.find(r=>r.kind.toLowerCase()===kind);return {stdout:record?JSON.stringify(record):''};
 }};
 return {host,t,endpoints,get creates(){return creates;},get stored(){return stored;},set ready(v){ready=v;},set probe(v){probe=v;}};
}
test('EKS uses shared renderer, create-only ownership, service endpoints and native readiness',async()=>{
 const f=eksFixture(),driver=createQualifiedEksRuntimeDriver(f.host);
 assert.equal(await driver.execute(input('eks')),'submitted');assert.equal(f.creates,1);
 assert.equal(await driver.observe(input('eks')),'verified');
 f.ready=false;assert.equal(await driver.observe(input('eks')),'unknown');f.ready=true;f.probe=false;assert.equal(await driver.observe(input('eks')),'unknown');
 f.stored[0].metadata.labels['saplings.io/flow-operation']='foreign';assert.equal(await driver.execute(input('eks')),'unknown');assert.equal(f.creates,1);
 assert.equal(await driver.execute({...input('eks'),scope:other}),'rejected-before-write');
});
test('endpoint proof rejects stale service ownership, duplicates and non-ready members',()=>{
 const f=eksFixture(),data=f.endpoints();assert.equal(verifyEksServiceEndpoints(data,f.t,'service-uid'),true);
 assert.equal(verifyEksServiceEndpoints(data,f.t,'replaced'),false);
 data.items[0].endpoints.push(data.items[0].endpoints[0]);assert.equal(verifyEksServiceEndpoints(data,f.t,'service-uid'),false);
});

test('node and SSR profiles preserve digest and configure server-only bind and startup readiness',()=>{
 for(const runtime of ['node','ssr']){
  const operation=op('ecs');operation.plan.spec.runtime=runtime;
  const target=fixedContainerTarget(scope,operation,'ecs');
  assert.equal(target.image,image);
  const p=containerRuntimeProfile(target);
  assert.equal(p.environment.find(v=>v.name==='PORT').value,'8080');
  assert.equal(p.environment.find(v=>v.name==='HOST').value,'0.0.0.0');
  assert.equal(p.startPeriod,runtime==='ssr'?60:30);
  assert.equal(p.startupProbe.httpGet.path,'/health');
 }
 const operation=op('eks');operation.plan.spec.runtime='unknown';
 assert.equal(fixedContainerTarget(scope,operation,'eks'),null);
});
test('EKS scaling is explicitly opted in and HPA stays bound to the workload and approved bounds',()=>{
 const operation=op('eks');operation.plan.spec.maxReplicas=4;
 assert.equal(fixedContainerTarget(scope,operation,'eks'),null);
 const target=fixedContainerTarget(scope,operation,'eks',true);
 const hpa=eksAutoscalingPolicy(target,65);
 assert.equal(hpa.spec.minReplicas,1);assert.equal(hpa.spec.maxReplicas,4);
 assert.equal(hpa.spec.scaleTargetRef.name,'app');
 assert.equal(hpa.metadata.namespace,target.namespace);
 assert.equal(hpa.metadata.labels['saplings.io/flow-operation'],target.operationIdentity);
 assert.throws(()=>eksAutoscalingPolicy(target,100));
 operation.plan.spec.maxReplicas=21;
 assert.equal(fixedContainerTarget(scope,operation,'eks',true),null);
});
