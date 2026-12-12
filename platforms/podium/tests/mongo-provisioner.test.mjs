import test from 'node:test';
import assert from 'node:assert/strict';
import {createMongoProvisioner} from '../dist/server/altair/mongo-provisioner.js';
import {mongoHosts,verifyMongoNative} from '../dist/server/altair/mongo-readiness.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'},namespaceUid='00000000-0000-0000-0000-000000000001';
const operation={id:'operation',plan:{kind:'database',name:'db',spec:{engine:'mongodb',plan:'critical',storageGiB:10}}};
const signal=new AbortController().signal,input={scope,operation,signal,fence:'fence'};
function fixture(){
 let saved=null,creates=0,qualified=true,native=true,uid=namespaceUid,closed=0;
 const nativeClient=async({hosts,replicaSet})=>({async command(db,cmd){
  if(cmd.hello)return {ok:1,setName:replicaSet,isWritablePrimary:native,hosts,primary:hosts[0]};
  if(cmd.connectionStatus)return {ok:1,authInfo:{authenticatedUsers:[{user:'app',db:'app'}],authenticatedUserRoles:[{role:'readWrite',db:'app'}]}};
  return {ok:1};
 },async close(){closed++;}});
 const host={bindings:[{scope,context:'fixture',namespaceUid}],async runner(args,stdin){
  if(args.includes('jsonpath={.metadata.uid}'))return {stdout:uid};
  if(args.includes('get'))return {stdout:saved?JSON.stringify(saved):''};
  if(args.includes('create')&&!args.includes('--dry-run=server')){creates++;saved={...JSON.parse(stdin),status:{phase:'Running',currentMongoDBMembers:3,currentStatefulSetReplicas:3}};}
  return {stdout:''};
 },async authorize(){return true;},async qualify(){return qualified;},
 async credentials(){return {version:'8.0.0',passwordSecret:'app-password',certificateSecret:'app-tls',caConfigMap:'app-ca',storageClass:'encrypted'};},
 nativeClient,async dispatch(_i,write){await write();return 'submitted';}};
 return {host,nativeClient,get saved(){return saved;},get creates(){return creates;},get closed(){return closed;},set qualified(v){qualified=v;},set native(v){native=v;},set uid(v){uid=v;}};
}
test('MongoDB create is fenced, TLS/SCRAM configured and verified only by native commands',async()=>{
 const f=fixture(),driver=createMongoProvisioner(f.host);
 assert.equal(await driver.execute(input),'submitted');assert.equal(f.creates,1);
 assert.equal(f.saved.spec.security.tls.enabled,true);assert.equal(f.saved.spec.security.tls.optional,false);
 assert.equal(f.saved.spec.users[0].roles[0].name,'readWrite');assert.equal(f.saved.spec.statefulSet.spec.volumeClaimTemplates[0].spec.resources.requests.storage,'10Gi');
 assert.equal(await driver.observe(input),'verified');assert.equal(f.closed,1);
 assert.equal(await driver.execute(input),'submitted');assert.equal(f.creates,1);
 f.native=false;assert.equal(await driver.observe(input),'unknown');assert.equal(f.closed,2);
 f.saved.metadata.labels['saplings.io/operation']='foreign';assert.equal(await driver.execute(input),'rejected-before-write');
 assert.equal(await driver.observe(input),'unknown');assert.equal(f.creates,1);
});
test('wrong tenant, namespace identity or qualification prevents dispatch',async()=>{
 const f=fixture(),driver=createMongoProvisioner(f.host);
 assert.equal(await driver.execute({...input,scope:other}),'rejected-before-write');
 f.qualified=false;assert.equal(await driver.execute(input),'rejected-before-write');f.qualified=true;
 f.uid='replaced';assert.equal(await driver.execute(input),'rejected-before-write');assert.equal(f.creates,0);
});
test('native command evidence rejects foreign replica hosts and elevated credentials',async()=>{
 const hosts=mongoHosts(scope,'db',3);let closed=0;
 const factory=async()=>({async command(_db,cmd){if(cmd.hello)return {ok:1,setName:'db',isWritablePrimary:true,hosts:[...hosts.slice(0,2),'foreign.example:27017'],primary:hosts[0]};return {ok:1};},async close(){closed++;}});
 assert.equal(await verifyMongoNative(factory,{scope,operation,members:3,signal}),false);assert.equal(closed,1);
 const elevated=async()=>({async command(_db,cmd){if(cmd.hello)return {ok:1,setName:'db',isWritablePrimary:true,hosts,primary:hosts[0]};return {ok:1,authInfo:{authenticatedUsers:[{user:'app',db:'app'}],authenticatedUserRoles:[{role:'root',db:'admin'}]}};},async close(){closed++;}});
 assert.equal(await verifyMongoNative(elevated,{scope,operation,members:3,signal}),false);assert.equal(closed,2);
});
