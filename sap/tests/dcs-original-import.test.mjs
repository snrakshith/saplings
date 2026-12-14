import test from 'node:test';import assert from 'node:assert/strict';import {originalDcsDraft} from '../shared/dcs-import.ts';import {evaluateFlag} from '../shared/siza.ts';
test('original DCS document maps account targeting, contact metadata and expiry without importing actor authority',()=>{
 const source={name:'legacy',type:'EXP',exp:'1hr',updatedAt:'2026-01-01T00:00:00Z',associated_accounts:['a','a'],status:true,created_by:'spoof',poc:{name:'Ops',escalation_mail:'ops@example.invalid',oncall_id:'team'}};
 const row=originalDcsDraft(source);assert.ok(row);assert.equal(row.enabled,true);assert.deepEqual(row.data.enabledAccounts,['a']);assert.equal(row.data.expiresAt,Date.parse('2026-01-01T01:00:00Z'));assert.equal(row.data.poc.escalationMail,'ops@example.invalid');assert.equal(Object.hasOwn(row.data,'created_by'),false);
 const flag={id:'legacy',name:row.name,data:row.data,state:'enabled'};assert.equal(evaluateFlag(flag,'a',{},Date.parse('2026-01-01T00:30:00Z')),true);assert.equal(evaluateFlag(flag,'b',{},Date.parse('2026-01-01T00:30:00Z')),false);assert.equal(evaluateFlag(flag,'a',{},Date.parse('2026-01-01T01:00:00Z')),false);
 assert.equal(originalDcsDraft({...source,updatedAt:null}),null);assert.equal(originalDcsDraft({...source,exp:'invalid'}),null);assert.equal(originalDcsDraft({...source,associated_accounts:['bad account']}),null);
});
