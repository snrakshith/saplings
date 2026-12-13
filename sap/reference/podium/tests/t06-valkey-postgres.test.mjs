import test from 'node:test';
import assert from 'node:assert/strict';
import {createValkeyProvisioner} from '../dist/server/altair/valkey-provisioner.js';
import {createSapValkeyOperator} from '../dist/server/altair/valkey-sap-provisioner.js';
import {createPostgresProvisioner} from '../dist/server/altair/postgres-provisioner.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'},uid='00000000-0000-0000-0000-000000000001';
const bindings=[{scope,context:'fixture',namespaceUid:uid}];
function fixture(engine){
 const operation={id:'db1',status:'running',plan:{kind:'database',name:'db',spec:{engine,plan:'critical',storageGiB:20}}};
 let record=null,writes=0,ready=true;
 const input={scope,operation,signal:new AbortController().signal,fence:'fixture'};
 const host={bindings,async authorize(){return true;},async verifyNamespace(){return true;},
  async profile(){return {operatorVersion:'0.1.14',engineVersion:'8.1.0',issuer:'fixture-ca',storageClass:'fixture-storage'};},
  async verifyReady(){return ready;},async verifyConnectivity(){return ready;},async dispatch(i,write){try{await write();return 'submitted';}catch{return 'unknown';}},
  async runner(args,body){
   if(args.includes('jsonpath={.metadata.uid}'))return {stdout:uid};
   if(args.includes('get'))return {stdout:record?JSON.stringify(record):''};
   if(args.includes('create')){const v=JSON.parse(body);if(!args.includes('--dry-run=server')){writes++;record={...v,metadata:{...v.metadata,uid},status:{readyInstances:3,conditions:[{type:'Ready',status:'True'}]}};}return {stdout:''};}
   throw Error('Unexpected command');
  }};
 return {host,input,getRecord:()=>record,writes:()=>writes,setReady:v=>{ready=v;}};
}
test('SAP Valkey composes existing driver and renders TLS, persistent storage and sentinel',async()=>{
 const f=fixture('valkey'),port=createSapValkeyOperator(f.host);
 const driver=createValkeyProvisioner({...f.host,operators:[port],selectedOperator:port.operator});
 assert.equal(await driver.execute(f.input),'submitted');assert.equal(f.writes(),1);
 const v=f.getRecord();assert.equal(v.apiVersion,'cache.cs.sap.com/v1alpha1');assert.equal(v.spec.replicas,3);
 assert.equal(v.spec.tls.enabled,true);assert.equal(v.spec.persistence.size,'20Gi');assert.equal(v.spec.sentinel.enabled,true);
 assert.equal(await driver.observe(f.input),'verified');
 v.spec.tls.enabled=false;assert.equal(await driver.observe(f.input),'unknown');assert.equal(await driver.execute(f.input),'rejected-before-write');
});
test('SAP Valkey denies unreviewed version and native readiness failure',async()=>{
 const f=fixture('valkey'),port=createSapValkeyOperator(f.host),driver=createValkeyProvisioner({...f.host,operators:[port],selectedOperator:port.operator});
 assert.equal(await driver.execute(f.input),'submitted');f.setReady(false);assert.equal(await driver.observe(f.input),'unknown');
 f.host.profile=async()=>({operatorVersion:'latest'});assert.equal(await driver.observe(f.input),'unknown');
});
test('CNPG validates bounded plans and detects changed identity during native observation',async()=>{
 const f=fixture('postgres'),driver=createPostgresProvisioner(f.host);
 assert.equal(await driver.execute({...f.input,operation:{...f.input.operation,plan:{...f.input.operation.plan,spec:{engine:'postgres',plan:'critical',storageGiB:0}}}}),'rejected-before-write');
 assert.equal(await driver.execute(f.input),'submitted');assert.equal(await driver.observe(f.input),'verified');
 f.host.verifyConnectivity=async()=>{f.getRecord().metadata.uid='replacement';return true;};
 assert.equal(await driver.observe(f.input),'unknown');assert.equal(f.writes(),1);
});
