import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedState,validateDomainData,initialState} from './domain-contracts.js';
test('protected business transitions require approval and cannot bypass conversion',()=>{
 assert.equal(initialState('campaigns'),'draft');
 assert.equal(allowedState('campaigns','draft','running',false),false);
 assert.equal(allowedState('campaigns','draft','running',true),true);
 assert.equal(allowedState('leads','qualified','converted',true),false);
 assert.equal(allowedState('opportunities','qualification','won',true),false);
 assert.equal(allowedState('leave_requests','pending','approved',false),false);
 assert.equal(allowedState('proposals','approved','completed',true),false);
});
test('currency, date intervals and time boundaries are validated',()=>{
 assert.throws(()=>validateDomainData('campaigns',{channel:'search',budgetMinor:-1,currency:'INR',startAt:'2026-12-11T00:00:00Z',endAt:'2026-12-10T00:00:00Z',objective:'leads'}));
 assert.throws(()=>validateDomainData('workforce_shifts',{employeeId:'11111111-1111-4111-8111-111111111111',startAt:'2026-12-11T09:00:00Z',endAt:'2026-12-11T08:00:00Z'}));
 assert.throws(()=>validateDomainData('compensation_records',{employeeId:'11111111-1111-4111-8111-111111111111',currency:'INR',amountMinor:100,effectiveDate:'2026-02-30'}));
});
