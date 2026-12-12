import test from 'node:test';
import assert from 'node:assert/strict';
import {activityWindow,dailyActivity} from '../src/server/delivery/runtime-activity.ts';
test('UTC activity window has seven days and excludes future data',()=>{
 const now=Date.parse('2026-12-12T13:00:00Z'),w=activityWindow(now);
 assert.equal(w.start,Date.parse('2026-12-06T00:00:00Z'));assert.equal(w.end,now);
 const days=dailyActivity(w,[{day:w.firstDay,status:'proposed',count:'3'},{day:w.lastDay,status:'unknown',count:2}]);
 assert.equal(days.length,7);assert.equal(days[0].date,'2026-12-06');assert.equal(days[0].requested,3);assert.equal(days[6].unknown,2);assert.equal(days[1].requested,0);
});
test('activity rejects unexpected and duplicated aggregates',()=>{
 const w=activityWindow(100),r={day:0,status:'proposed',count:1};
 assert.equal(dailyActivity(w,[r]).length,1);
 assert.throws(()=>dailyActivity(w,[r,r]));assert.throws(()=>dailyActivity(w,[{...r,day:1}]));assert.throws(()=>dailyActivity(w,[{...r,count:-1}]));assert.throws(()=>dailyActivity(w,[{...r,status:'running'}]));
 assert.throws(()=>activityWindow(NaN));
});
