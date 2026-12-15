import './container-traffic-journal.test.mjs';
import './container-traffic-reconcile.test.mjs';
import './container-runtime-profile-isolated.test.mjs';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createImageBuildPipeline} from '../dist/server/flow/container-image.js';
import {createContainerDeliveryDriver,createContainerDeliveryDiagnostics} from '../dist/server/flow/container-host.js';
import {RuntimeOperationStore} from '../dist/server/delivery/runtime-store.js';
import {runRuntimeOperation} from '../dist/server/delivery/runtime-worker.js';
import {readDeliveryDiagnostics} from '../dist/server/delivery/provider-diagnostics.js';
import assert from 'node:assert/strict';
import {containerRuntimeProfile,eksAutoscalingPolicy} from '../dist/server/flow/container-runtime-profile.js';
import {fixedContainerTarget} from '../dist/server/flow/container-target.js';
import {createEcsRuntimeDriver} from '../dist/server/flow/ecs-container-driver.js';
import {createQualifiedEksRuntimeDriver,verifyEksServiceEndpoints} from '../dist/server/flow/eks-container-profile.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'},signal=new AbortController().signal;
const image='registry.example.org/team/app@sha256:'+'a'.repeat(64);
const op=target=>({id:'operation',status:'running',revision:3,requestedBy:'editor',approvedBy:'operator',plan:{kind:'container',name:'app',spec:{target,image,port:8080,healthPath:'/health',replicas:1,maxReplicas:1,cpu:512,memoryMiB:1024}}});
const input=target=>({scope,operation:op(target),signal,fence:'fixture'});
function ecsFixture({logs=false,autoscaling=false}={}){
 const t=fixedContainerTarget(scope,op('ecs'),'ecs'),account='123456789012',region='us-east-1',prefix='arn:aws:ecs:'+region+':'+account+':',cluster=prefix+'cluster/cluster',service=prefix+'service/cluster/service',namespaceArn='arn:aws:servicediscovery:'+region+':'+account+':namespace/ns-fixture',executionRoleArn='arn:aws:iam::'+account+':role/execution';
 const binding={...(logs?{logGroup:'/podium/fixture'}:{}),scope,name:'app',account,region,cluster:'cluster',service:'service',namespaceArn,executionRoleArn,discoveryName:'app',subnets:['subnet-12345678'],securityGroups:['sg-12345678']};
 let arn=prefix+'task-definition/old:1',definition=null,tags=[],writes=0,healthy=true,caller=account,probe=true,policy=null,tagOwner=t.resourceIdentity;
 const taskId=prefix+'task/cluster/'+'1'.repeat(32);
 const host={bindings:[binding],...(autoscaling?{autoscaling:{cpuTargetPercent:65}}:{}),async authorize(){return true;},async qualify(){return true;},async dispatch(_i,write){await write();return 'submitted';},async probe(i){assert.equal(i.hostname,'app');return probe;},
 async run(args){
 const [api,action]=args;
 if(api==='sts')return {Account:caller};
 if(action==='describe-scalable-targets')return {ScalableTargets:[{ResourceId:'service/cluster/service',ServiceNamespace:'ecs',ScalableDimension:'ecs:service:DesiredCount',MinCapacity:1,MaxCapacity:4,ScalableTargetARN:'arn:aws:application-autoscaling:'+region+':'+account+':scalable-target/fixture',SuspendedState:{DynamicScalingInSuspended:false,DynamicScalingOutSuspended:false,ScheduledScalingSuspended:false}}]};
 if(action==='list-tags-for-resource')return {Tags:{'saplings:resource':tagOwner}};
 if(action==='describe-scaling-policies')return {ScalingPolicies:policy?[policy]:[]};
 if(action==='put-scaling-policy'){writes++;policy={PolicyName:args[args.indexOf('--policy-name')+1],ResourceId:'service/cluster/service',ServiceNamespace:'ecs',ScalableDimension:'ecs:service:DesiredCount',PolicyType:'TargetTrackingScaling',TargetTrackingScalingPolicyConfiguration:JSON.parse(args[args.indexOf('--target-tracking-scaling-policy-configuration')+1])};return {};}
 if(action==='get-log-events'){assert.equal(args[args.indexOf('--log-group-name')+1],'/podium/fixture');assert.equal(args[args.indexOf('--log-stream-name')+1],'podium/app/'+'1'.repeat(32));return {events:[{timestamp:Date.now(),message:JSON.stringify({code:'deployment-submitted',secret:'discard'})},{timestamp:Date.now(),message:'raw secret'}]};}
 if(action==='describe-services')return {services:[{serviceArn:service,clusterArn:cluster,status:'ACTIVE',schedulingStrategy:'REPLICA',launchType:'FARGATE',deploymentController:{type:'ECS'},networkConfiguration:{awsvpcConfiguration:{assignPublicIp:'DISABLED',subnets:binding.subnets,securityGroups:binding.securityGroups}},tags:[{key:'saplings:resource',value:t.resourceIdentity}],serviceConnectConfiguration:{enabled:true,namespace:namespaceArn,services:[{portName:'http',discoveryName:'app',clientAliases:[{port:8080,dnsName:'app'}]}]},taskDefinition:arn,desiredCount:1,runningCount:1,pendingCount:0,deployments:[{status:'PRIMARY',taskDefinition:arn,rolloutState:'COMPLETED',desiredCount:1,runningCount:1,pendingCount:0}]}],failures:[]};
 if(action==='register-task-definition'){writes++;const payload=JSON.parse(args[args.indexOf('--cli-input-json')+1]);tags=payload.tags;const {tags:_tags,...task}=payload;definition={...task,status:'ACTIVE',taskDefinitionArn:prefix+'task-definition/'+payload.family+':2'};return {taskDefinition:definition};}
 if(action==='describe-task-definition')return {taskDefinition:definition,tags};
 if(action==='update-service'){writes++;arn=args[args.indexOf('--task-definition')+1];return {};}
 if(action==='list-tasks')return {taskArns:[taskId]};
 if(action==='describe-tasks')return {tasks:[{taskArn:taskId,clusterArn:cluster,taskDefinitionArn:arn,lastStatus:'RUNNING',healthStatus:healthy?'HEALTHY':'UNHEALTHY',containers:[{name:'app',imageDigest:'sha256:'+t.digest,lastStatus:'RUNNING',healthStatus:'HEALTHY'}]}],failures:[]};
 throw Error('Unexpected ECS command');
 }};
 return {host,get writes(){return writes;},set healthy(v){healthy=v;},set caller(v){caller=v;},set probe(v){probe=v;},set tagOwner(v){tagOwner=v;}};
}
test('Fargate deploy registers exact task, updates only bound private service, verifies native task and endpoint health',async()=>{
 const f=ecsFixture(),driver=createEcsRuntimeDriver(f.host);
 assert.equal(await driver.execute(input('ecs')),'submitted');assert.equal(f.writes,2);
 assert.equal(await driver.observe(input('ecs')),'verified');
 f.healthy=false;assert.equal(await driver.observe(input('ecs')),'unknown');f.healthy=true;f.probe=false;assert.equal(await driver.observe(input('ecs')),'unknown');
 assert.equal(await driver.execute({...input('ecs'),scope:other}),'rejected-before-write');assert.equal(f.writes,2);
 f.caller='000000000000';await assert.rejects(driver.execute(input('ecs')));assert.equal(f.writes,2);
});
function eksFixture({autoscaling=false}={}){
 const t=fixedContainerTarget(scope,op('eks'),'eks'),uid='00000000-0000-0000-0000-000000000001';
 let stored=[],creates=0,ready=true,probe=true,rsOwner='deployment-uid',podOwner='rs-uid',podImage=image,replaced=false,logReads=0;
 const diagnosticPod=()=>({metadata:{namespace:t.namespace,name:'app-pod',uid:'pod-uid',ownerReferences:[{kind:'ReplicaSet',uid:podOwner,controller:true}]},spec:{containers:[{name:'app',image:podImage}]},status:{phase:'Running',containerStatuses:[{name:'app',imageID:podImage}]}});
 const endpoints=()=>({items:[{kind:'EndpointSlice',metadata:{namespace:t.namespace,labels:{'kubernetes.io/service-name':'app'},ownerReferences:[{kind:'Service',name:'app',uid:'service-uid'}]},ports:[{name:'http',port:8080,protocol:'TCP'}],endpoints:[{conditions:{ready},targetRef:{kind:'Pod',namespace:t.namespace,uid:'pod-uid'},addresses:['10.0.0.1']}]}]});
 const host={bindings:[{scope,context:'fixture',namespaceUid:uid}],...(autoscaling?{autoscaling:{cpuTargetPercent:65}}:{}),async authorize(){return true;},async qualify(){return true;},async dispatch(_i,write){await write();return 'submitted';},async probe(i){assert.equal(i.hostname,'app.'+t.namespace+'.svc.cluster.local');return probe;},
 async runner(args,stdin){
 if(args.includes('jsonpath={.metadata.uid}'))return {stdout:uid};
 if(args.some(arg=>arg==='endpointslices.discovery.k8s.io'))return {stdout:JSON.stringify(endpoints())};
 if(args.includes('replicasets'))return {stdout:JSON.stringify({items:[{metadata:{namespace:t.namespace,name:'app-rs',uid:'rs-uid',ownerReferences:[{kind:'Deployment',name:'app',uid:rsOwner,controller:true}]}}]})};
 if(args.includes('pods'))return {stdout:JSON.stringify({items:[diagnosticPod()]})};
 if(args.includes('logs')){
  assert.ok(args.includes('--timestamps=true'));assert.ok(args.includes('--limit-bytes=65536'));assert.ok(args.includes('--tail=200'));
  assert.equal(args[args.indexOf('logs')+1],'app-pod');
  logReads++;
  const timestamp=new Date().toISOString(),old=new Date(0).toISOString();
  return {stdout:[timestamp+' '+JSON.stringify({code:'deployment-submitted',secret:'discard',at:0}),timestamp+' raw secret',old+' '+JSON.stringify({code:'health-check-passed',at:Date.now()}),JSON.stringify({code:'health-check-passed',at:Date.now()})].join('\n')};
 }
 if(args.includes('pod')&&args.includes('app-pod')){
  const p=diagnosticPod();if(replaced)p.metadata.uid='different-uid';
  return {stdout:JSON.stringify(p)};
 }
 if(args.includes('create')){if(!args.includes('--dry-run=server')){creates++;stored=JSON.parse(stdin).items.map(r=>({...r,metadata:{...r.metadata,uid:r.kind.toLowerCase()+'-uid',resourceVersion:'1',generation:1},spec:{...r.spec,...(r.kind==='Service'?{clusterIP:'10.0.0.10'}:{})},...(r.kind==='Deployment'?{status:{observedGeneration:1,readyReplicas:1,updatedReplicas:1,availableReplicas:1,conditions:[{type:'Available',status:'True'}]}}:r.kind==='HorizontalPodAutoscaler'?{status:{observedGeneration:1,currentReplicas:1,desiredReplicas:1,conditions:[{type:'ScalingActive',status:'True'}]}}:{})}));}return {stdout:''};}
 const kind=args[args.indexOf('get')+1],record=stored.find(r=>r.kind.toLowerCase()===kind);return {stdout:record?JSON.stringify(record):''};
 }};
 return {host,t,endpoints,get creates(){return creates;},get stored(){return stored;},get logReads(){return logReads;},set ready(v){ready=v;},set probe(v){probe=v;},set rsOwner(v){rsOwner=v;},set podOwner(v){podOwner=v;},set podImage(v){podImage=v;},set replaced(v){replaced=v;}};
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

test('native scaling policy dispatch and observation are bounded and ownership fenced',async()=>{
 const f=ecsFixture({autoscaling:true}),driver=createEcsRuntimeDriver(f.host),i=input('ecs');i.operation.plan.spec.maxReplicas=4;
 assert.equal(await driver.execute(i),'submitted');assert.equal(f.writes,3);
 assert.equal(await driver.observe(i),'verified');
 f.tagOwner='foreign';
 assert.equal(await driver.observe(i),'unknown');
 await assert.rejects(driver.execute(i));assert.equal(f.writes,3);
 const e=eksFixture({autoscaling:true}),k=createQualifiedEksRuntimeDriver(e.host),j=input('eks');j.operation.plan.spec.maxReplicas=4;
 assert.equal(await k.execute(j),'submitted');assert.equal(await k.observe(j),'verified');
 const hpa=e.stored.find(r=>r.kind==='HorizontalPodAutoscaler');
 hpa.status.conditions[0].status='False';
 assert.equal(await k.observe(j),'unknown');
});
test('native ECS logs are projected through the existing safe diagnostics API',async()=>{
 const f=ecsFixture({logs:true}),driver=createEcsRuntimeDriver(f.host),i=input('ecs');
 i.operation.createdAt=Date.now()-1000;
 assert.equal(await driver.execute(i),'submitted');
 const reader=createContainerDeliveryDiagnostics({ecs:f.host});
 const result=await readDeliveryDiagnostics(reader,scope,i.operation);
 assert.equal(result.state,'available');assert.equal(result.events.length,1);
 assert.equal(result.events[0].code,'deployment-submitted');
 assert.equal(JSON.stringify(result).includes('secret'),false);
 assert.equal((await readDeliveryDiagnostics(reader,other,i.operation)).state,'unknown');
});
test('signed publication through the canonical operation journal, worker and native provider fixture',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
  const store=new RuntimeOperationStore(db),f=ecsFixture();
  const {privateKey,publicKey}=generateKeyPairSync('ed25519'),pem=publicKey.export({format:'pem',type:'spki'});
  const digest='a'.repeat(64),destination='registry.example.org/team/app';
  let receipt=null,observed=digest;
  const publish=createImageBuildPipeline({bindings:[{scope,sourceRepository:'owner/repo',destinationRepository:destination,builderId:'fixture',publicKey:pem}],async authorize(){return true;},
   async build(i){return {path:'/fixture.tar',commit:i.commit,builderId:'fixture',async close(){}};},
   registry:{async digest(){return digest;},async publish(){},async observe(){return observed;}},
   async dispatch(_i,write){await write();return 'submitted';},async sign(_i,bytes){return sign(null,bytes,privateKey).toString('base64url');},async save(_i,value){receipt=value;}
  });
  await publish({scope,buildId:'00000000-0000-0000-0000-000000000001',repository:'owner/repo',commit:'b'.repeat(40),dockerfile:'Dockerfile',signal});
  const driver=createContainerDeliveryDriver({ecs:f.host,images:{async resolve(s){return s.tenantId===scope.tenantId&&receipt?{receipt,publicKey:pem,builderId:'fixture'}:null;},async observe(){return observed;}}});
  const plan={...op('ecs').plan,spec:{...op('ecs').plan.spec,runtime:'ssr'}};
  const req=store.request(scope,'flow','editor','t04-container-key-001',plan);
  store.transition(scope,'flow',req.id,req.revision,'operator','approve');
  assert.equal((await runRuntimeOperation(store,scope,'flow','worker',driver)).status,'succeeded');
  assert.equal(f.writes,2);assert.equal(store.list(other,'flow').length,0);
  assert.equal(await runRuntimeOperation(store,scope,'flow','worker',driver),null);
  assert.equal(f.writes,2);
  observed='c'.repeat(64);
  const next=store.request(scope,'flow','editor','t04-container-key-002',plan);
  store.transition(scope,'flow',next.id,next.revision,'operator','approve');
  assert.equal((await runRuntimeOperation(store,scope,'flow','worker',driver)).status,'failed');
  assert.equal(f.writes,2);
 }finally{db.close();}
});

test('Node and SSR profiles are composed into both native workload paths',async()=>{
 for(const runtime of ['node','ssr']){
  const f=ecsFixture(),i=input('ecs');i.operation.plan.spec.runtime=runtime;
  const driver=createEcsRuntimeDriver(f.host);
  assert.equal(await driver.execute(i),'submitted');assert.equal(await driver.observe(i),'verified');
  const e=eksFixture(),j=input('eks');j.operation.plan.spec.runtime=runtime;
  const k=createQualifiedEksRuntimeDriver(e.host);
  assert.equal(await k.execute(j),'submitted');assert.equal(await k.observe(j),'verified');
  const spec=e.stored.find(r=>r.kind==='Deployment').spec.template.spec.containers[0];
  assert.equal(spec.env.find(v=>v.name==='PORT').value,'8080');
  assert.equal(spec.startupProbe.failureThreshold,runtime==='ssr'?12:6);
 }
});

test('EKS log reader verifies ownership and digest, uses provider time, and rejects replaced pods',async()=>{
 const f=eksFixture(),driver=createQualifiedEksRuntimeDriver(f.host),i=input('eks');
 i.operation.createdAt=Date.now()-1000;
 assert.equal(await driver.execute(i),'submitted');
 const reader=createContainerDeliveryDiagnostics({eks:f.host});
 const read=(s=scope)=>readDeliveryDiagnostics(reader,s,i.operation);
 const result=await read();
 assert.equal(result.state,'available');assert.equal(result.events.length,1);assert.equal(result.events[0].code,'deployment-submitted');
 assert.ok(result.events[0].at>=i.operation.createdAt);
 assert.equal(JSON.stringify(result).includes('secret'),false);
 assert.equal(f.logReads,1);
 assert.equal((await read(other)).state,'unknown');assert.equal(f.logReads,1);
 f.rsOwner='foreign';assert.equal((await read()).state,'unknown');assert.equal(f.logReads,1);f.rsOwner='deployment-uid';
 f.podOwner='foreign';assert.equal((await read()).state,'unknown');assert.equal(f.logReads,1);f.podOwner='rs-uid';
 f.podImage='registry.example.org/team/app@sha256:'+'b'.repeat(64);
 assert.equal((await read()).state,'unknown');assert.equal(f.logReads,1);f.podImage=image;
 f.replaced=true;assert.equal((await read()).state,'unknown');assert.equal(f.logReads,2);
});
