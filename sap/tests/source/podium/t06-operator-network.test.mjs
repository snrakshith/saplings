import test from 'node:test';
import assert from 'node:assert/strict';
import {createKafkaProvisioner} from '../dist/server/altair/kafka-provisioner.js';
import {renderDatabaseNetworkPolicy} from '../dist/server/altair/database-network-policy.js';
import {provisionerNamespace,provisionerOperationIdentity} from '../dist/server/altair/provisioner-identity.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'};
const uid='00000000-0000-0000-0000-000000000001';
const operation={id:'db1',status:'running',plan:{kind:'database',name:'events',spec:{engine:'kafka',plan:'dev',partitions:3,replicas:1,retentionHours:24}}};
function fixture(){
 const records=new Map();let writes=0;
 const host={bindings:[{scope,context:'fixture',namespaceUid:uid}],async authorize(){return true;},async profile(){return {cluster:'fixture',operatorVersion:'0.45.0'};},
  async dispatch(input,write){try{await write();return 'submitted';}catch{return 'unknown';}},
  async verifyNative(){return true;},
  async runner(args,body){
   if(args.includes('namespace')&&args.includes('jsonpath={.metadata.uid}'))return {stdout:uid};
   if(args.includes('get'))return {stdout:JSON.stringify(records.get(args[args.indexOf('get')+2])??null).replace(/^null$/,'')};
   if(args.includes('create')){const v=JSON.parse(body);if(!args.includes('--dry-run=server')){writes++;records.set(v.metadata.name,{...v,metadata:{...v.metadata,generation:1},status:{observedGeneration:1,conditions:[{type:'Ready',status:'True'}]}});}return {stdout:''};}
   throw Error('Unexpected command');
  }};
 const input={scope,operation,fence:'fixture',signal:new AbortController().signal};
 return {host,input,records,writes:()=>writes};
}
test('Kafka creates exact scoped topic and TLS principal and verifies independent readiness',async()=>{
 const f=fixture(),driver=createKafkaProvisioner(f.host);
 assert.equal(await driver.execute(f.input),'submitted');assert.equal(f.writes(),2);
 const values=[...f.records.values()],user=values.find(v=>v.kind==='KafkaUser'),topic=values.find(v=>v.kind==='KafkaTopic');
 assert.equal(topic.spec.partitions,3);assert.equal(topic.spec.config['retention.ms'],86400000);
 assert.equal(user.spec.authentication.type,'tls');assert.equal(user.spec.authorization.acls[0].resource.name,topic.spec.topicName);
 assert.ok(user.spec.authorization.acls.every(a=>a.resource.name!=='*'&&a.resource.patternType==='literal'));
 assert.equal(await driver.observe(f.input),'verified');
 assert.equal(await driver.execute(f.input),'submitted');assert.equal(f.writes(),2);
});
test('Kafka denies unbound scope and unreviewed operator profile',async()=>{
 const f=fixture(),driver=createKafkaProvisioner(f.host);
 assert.equal(await driver.execute({...f.input,scope:{...scope,tenantId:'other'}}),'rejected-before-write');
 f.host.profile=async()=>({cluster:'fixture',operatorVersion:'latest'});
 assert.equal(await driver.execute(f.input),'rejected-before-write');assert.equal(f.writes(),0);
});
test('Kafka half-created pair is unknown and never redispatched',async()=>{
 const f=fixture(),driver=createKafkaProvisioner(f.host);await driver.execute(f.input);
 const key=[...f.records.keys()].find(k=>k.endsWith('-user'));f.records.delete(key);
 assert.equal(await driver.execute(f.input),'unknown');assert.equal(await driver.observe(f.input),'unknown');assert.equal(f.writes(),2);
});
test('Kafka foreign ACLs, stale generations and failed native verification cannot verify',async()=>{
 const f=fixture(),driver=createKafkaProvisioner(f.host);await driver.execute(f.input);
 const user=[...f.records.values()].find(v=>v.kind==='KafkaUser');
 user.spec.authorization.acls.push({resource:{type:'topic',name:'*'},operations:['All']});
 assert.equal(await driver.observe(f.input),'unknown');assert.equal(await driver.execute(f.input),'rejected-before-write');
 user.spec.authorization.acls.pop();user.status.observedGeneration=0;
 assert.equal(await driver.observe(f.input),'unknown');
 user.status.observedGeneration=1;f.host.verifyNative=async()=>false;assert.equal(await driver.observe(f.input),'unknown');
});
const policy={scope,operation,databaseLabels:{'saplings.io/operation':provisionerOperationIdentity(scope,operation.id)},ports:[9093],
 ingress:[{namespace:provisionerNamespace(scope),podLabels:{app:'client'}}],egress:[]};
test('database policy selects exact owned pods and peers; empty egress denies egress',()=>{
 const rendered=renderDatabaseNetworkPolicy(policy);
 assert.equal(rendered.metadata.namespace,provisionerNamespace(scope));
 assert.deepEqual(rendered.spec.policyTypes,['Ingress','Egress']);
 assert.equal(rendered.spec.ingress[0].from[0].namespaceSelector.matchLabels['kubernetes.io/metadata.name'],provisionerNamespace(scope));
 assert.deepEqual(rendered.spec.egress,[]);
});
test('database policy rejects broad or invalid selectors and ports',()=>{
 for(const patch of [{databaseLabels:{}},{databaseLabels:{'saplings.io/operation':'foreign'}},{ingress:[{namespace:'*',podLabels:{app:'client'}}]},{ingress:[{namespace:'client',podLabels:{}}]},{ports:[0]}])
  assert.throws(()=>renderDatabaseNetworkPolicy({...policy,...patch}));
});
