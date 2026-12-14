import test from 'node:test';
import assert from 'node:assert/strict';
import {trends,funnel,retention} from '../server/modules/pulse/analytics.ts';
import {orderInput,orderAmount} from '../server/modules/kubera/orders.ts';
test('Pulse source-derived analytics: unique users, ordered repeated steps and mature retention cohorts',()=>{
 const row=(event,distinctId,eventId,date)=>({event,distinctId,eventId,receivedAt:new Date(date)});
 const rows=[row('view','a','1','2026-01-01T01:00Z'),row('buy','b','2','2026-01-01T02:00Z'),row('view','b','3','2026-01-01T03:00Z'),row('view','a','4','2026-01-02T01:00Z'),row('buy','a','5','2026-01-02T02:00Z'),row('view','a','6','2026-01-08T01:00Z')];
 assert.equal(trends(rows).find(x=>x.day==='2026-01-01'&&x.event==='view').users,2);
 assert.deepEqual(funnel(rows,['view','view','buy']).map(x=>x.users),[2,1,1]);
 assert.deepEqual(funnel(rows,['view','buy']).map(x=>x.users),[2,1]);
 assert.deepEqual(retention(rows,'view',new Date('2026-01-09T00:00Z')),[{cohort:'2026-01-01',users:2,day1:1,day7:1}]);
 assert.equal(retention(rows.slice(0,3),'view',new Date('2026-01-02T12:00Z'))[0].day1,null);
});
test('Kubera original order input and minor-unit overflow validation',()=>{
 const valid={productId:'12345678-1234-1234-1234-123456789abc',quantity:2,customerEmail:'Test@example.invalid',idempotencyKey:'order-test-01'};
 assert.equal(orderInput(valid).customerEmail,'test@example.invalid');
 assert.equal(orderInput({...valid,quantity:101}),null);assert.equal(orderInput({...valid,quantity:1.5}),null);
 assert.equal(orderAmount(1200,3),3600);assert.throws(()=>orderAmount(2147483647,2),{code:'amount_overflow'});
});
