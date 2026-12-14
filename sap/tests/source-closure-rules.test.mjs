import test from 'node:test';
import assert from 'node:assert/strict';
import rules from '../server/modules/siza/closure-rules.cjs';
test('team permissions combine without weakening direct access',()=>{
 assert.deepEqual(rules.mergeGrants({cms:'write'},[{cms:'read',support:'read'},{support:'write'}]),{cms:'write',support:'write'});
 assert.throws(()=>rules.mergeGrants({},[{cms:'admin'}]));
 assert.throws(()=>rules.mergeGrants({},[JSON.parse('{"__proto__":"write"}')]));
});
test('ticket tags normalize, deduplicate and reject malformed input',()=>{
 assert.deepEqual(rules.normalizeTags([' Billing ','billing','bug']),['billing','bug']);
 assert.throws(()=>rules.normalizeTags(['<bad>']));
 assert.throws(()=>rules.normalizeTags(Array(21).fill('a')));
});
test('webhook retry delay is bounded and invalid attempts are rejected',()=>{
 assert.equal(rules.retryDelay(1),2000);
 assert.equal(rules.retryDelay(8),256000);
 assert.throws(()=>rules.retryDelay(9));
});

test('business hours skip weekends and respect timezone offset changes',()=>{
 const cal={timezone:'America/New_York',weekdays:[1,2,3,4,5],startHour:9,endHour:17};
 assert.equal(new Date(rules.businessDeadline(Date.parse('2026-03-06T21:00:00Z'),2,cal)).toISOString(),'2026-03-09T14:00:00.000Z');
 assert.equal(new Date(rules.businessDeadline(Date.parse('2026-03-09T13:30:30Z'),1,cal)).toISOString(),'2026-03-09T14:30:30.000Z');
 assert.throws(()=>rules.validateCalendar({...cal,timezone:'Mars/Olympus'}));
 assert.throws(()=>rules.validateCalendar({...cal,weekdays:[1,1,2,3,4]}));
});

test('holiday exclusions and pause/resume preserve remaining working time',()=>{
 const cal={timezone:'UTC',weekdays:[1,2,3,4,5],startHour:9,endHour:17,holidays:['2026-12-14']};
 const start=Date.parse('2026-12-11T16:00:00Z');
 assert.equal(new Date(rules.businessDeadline(start,2,cal)).toISOString(),'2026-12-15T10:00:00.000Z');
 const paused=rules.pauseSla(start,{response_due_at:'2026-12-15T10:00:00Z',resolution_due_at:'2026-12-15T11:00:00Z',sla_calendar:cal});
 assert.equal(paused.response,7200000);assert.equal(paused.resolution,10800000);
 const resumed=rules.resumeSla(Date.parse('2026-12-15T16:00:00Z'),paused);
 assert.equal(new Date(resumed.response).toISOString(),'2026-12-16T10:00:00.000Z');
 assert.throws(()=>rules.pauseSla(start,{resolution_due_at:new Date(start-1),sla_calendar:null}));
 assert.throws(()=>rules.validateCalendar({...cal,holidays:['2026-02-30']}));
});
