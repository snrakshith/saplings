import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createT01MockInfrastructure} from './fixtures/t01-mock-infrastructure.mjs';
const scope={projectId:'alpha',tenantId:'one',environment:'test'},signal=new AbortController().signal;
const operation={id:'op',plan:{kind:'container',name:'api',spec:{}},requestedBy:'editor',approvedBy:'operator',revision:3};
test('mock infrastructure is scope-bound, fenced, durable and never qualifies production',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'t01-fixture-')),file=join(dir,'provider.sqlite');
 let fixture;
 try{
  assert.throws(()=>createT01MockInfrastructure(file,{...scope,environment:'production'}));
  fixture=createT01MockInfrastructure(file,scope);
  const input={scope,operation,fence:'first',signal};
  assert.equal(await fixture.driver.execute({...input,scope:{...scope,tenantId:'two'}}),'rejected-before-write');
  assert.equal(await fixture.driver.execute({...input,operation:{...operation,approvedBy:'editor'}}),'rejected-before-write');
  assert.equal(await fixture.driver.execute(input),'submitted');
  assert.equal(await fixture.driver.execute(input),'submitted');
  assert.equal(await fixture.driver.execute({...input,fence:'second'}),'unknown');
  assert.equal(fixture.count(),1);
  fixture.close();fixture=undefined;
  fixture=createT01MockInfrastructure(file,scope);
  assert.equal(await fixture.driver.observe(input),'verified');
  fixture.setObservationUnavailable(true);
  assert.equal(await fixture.reconciliation.observe(scope,operation,signal),'unknown');
  fixture.setObservationUnavailable(false);
  assert.equal(await fixture.reconciliation.observe(scope,operation,signal),'verified-success');
  assert.equal((await fixture.observations(scope,'flow',signal)).mode,'fixture');
  await assert.rejects(fixture.observations({...scope,environment:'production'},'flow',signal));
 }finally{fixture?.close();rmSync(dir,{recursive:true,force:true});}
});
