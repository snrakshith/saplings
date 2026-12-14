import test from 'node:test';
import assert from 'node:assert/strict';
import {simulatedEnvelope} from '../server/modules/pigeon/provider-contract.ts';
import {leaseExhausted,MAX_JOB_ATTEMPTS} from '../server/app/job-lease.ts';
test('mock envelope hashes only immutable message fields, never mutable job metadata',()=>{
 const message={recipient:'a@example.invalid',subject:'Welcome',body:'Hello'};
 for(const kind of ['mock','smtp','aws-ses'])assert.deepEqual(simulatedEnvelope(kind,'email',{...message,status:'running',claim:'one',attempts:1}),simulatedEnvelope(kind,'email',{...message,status:'delivered',attempts:2,receipt:'two'}));
 assert.notEqual(simulatedEnvelope('mock','email',message).sha256,simulatedEnvelope('mock','email',{...message,body:'Other'}).sha256);
});
test('workers share attempt ceiling',()=>{assert.equal(MAX_JOB_ATTEMPTS,5);assert.equal(leaseExhausted(4),false);assert.equal(leaseExhausted(5),true);});
