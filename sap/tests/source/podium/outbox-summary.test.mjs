import test from 'node:test';
import assert from 'node:assert/strict';
import {outboxSummary} from '../src/server/delivery/outbox-summary.ts';
test('outbox summary exposes only explicit counts',()=>{
 assert.deepEqual(outboxSummary([{state:'pending',count:'3',recipient:'private'},{state:'dead',count:1}]),{pending:3,running:0,delivered:0,dead:1});
 assert.deepEqual(outboxSummary([]),{pending:0,running:0,delivered:0,dead:0});
});
test('outbox summary rejects ambiguous or invalid records',()=>{
 const row={state:'pending',count:1};
 for(const rows of [[row,row],[{...row,count:-1}],[{...row,state:'unexpected'}],[{...row,count:null}]])assert.throws(()=>outboxSummary(rows));
});
