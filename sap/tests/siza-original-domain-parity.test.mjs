import test from 'node:test';
import assert from 'node:assert/strict';
import {businessInput,businessTransitions,initialBusinessState,canBusiness,ownsBusinessRecord,isBusinessResource} from '../shared/business.ts';
import {originalFormaDraft,originalFormaAnswers} from '../shared/forma-import.ts';
const actor={tenantId:'a',userId:'one',email:'one@example.invalid',role:'editor',sessionId:'s',businessGrants:{CRM:'write',CareOS:'read'}};
test('native domain contracts prevent direct conversion, unreviewed campaign and commercial completion',()=>{
 assert.equal(initialBusinessState('campaigns'),'draft');
 assert.ok(!businessTransitions('campaigns','draft',false).includes('running'));assert.ok(!businessTransitions('campaigns','draft',true).includes('running'));
 assert.ok(!businessTransitions('leads','qualified',true).includes('converted'));assert.ok(!businessTransitions('opportunities','qualification',true).includes('won'));
 assert.ok(!businessTransitions('leave_requests','pending',false).includes('approved'));assert.ok(!businessTransitions('proposals','approved',true).includes('completed'));
 const check=(r,data)=>businessInput(r,{name:'Example',data});
 assert.equal(check('campaigns',{channel:'search',budgetMinor:-1,currency:'INR',startAt:'2026-12-11T00:00:00Z',endAt:'2026-12-10T00:00:00Z',objective:'leads'}),null);
 assert.equal(check('workforce_shifts',{employeeId:'employee',startAt:'2026-12-11T09:00:00Z',endAt:'2026-12-11T08:00:00Z'}),null);
 assert.equal(check('compensation_records',{employeeId:'employee',currency:'INR',amountMinor:100,effectiveDate:'2026-02-30'}),null);
 assert.equal(check('workforce_shifts',{employeeId:'employee',startAt:'2026-12-11T09:00:00Z',endAt:'2026-12-12T10:00:00Z'}),null);
 assert.equal(check('timesheets',{employeeId:'employee',startAt:'2026-12-11T09:00:00Z',endAt:'2026-12-11T10:00:00Z',minutes:61}),null);
});
test('native business policy denies unknown resources, unsafe claims and ungranted ownership expansion',()=>{
 assert.equal(canBusiness(actor,'contacts','write'),true);assert.equal(canBusiness(actor,'tickets','read'),true);assert.equal(canBusiness(actor,'tickets','write'),false);assert.equal(canBusiness(actor,'employees','read'),false);assert.equal(canBusiness({...actor,role:'viewer'},'contacts','write'),false);assert.equal(canBusiness({...actor,role:'unknown'},'contacts','read'),false);
 assert.equal(canBusiness({...actor,role:'admin'},'__proto__','read'),false);assert.equal(canBusiness({...actor,businessGrants:null},'contacts','read'),false);assert.equal(canBusiness({...actor,role:'owner',businessGrants:{CRM:true}},'contacts','read'),false);assert.equal(isBusinessResource('__proto__'),false);
 assert.equal(ownsBusinessRecord(actor,'contacts','one','write'),true);assert.equal(ownsBusinessRecord(actor,'contacts','two','read'),false);
 const all={...actor,businessGrants:{CRM:'write','CRM-all':'read'}};assert.equal(ownsBusinessRecord(all,'contacts','two','read'),true);assert.equal(ownsBusinessRecord(all,'contacts','two','write'),false);
 const hr={...actor,businessGrants:{PeopleOS:'write'}};assert.equal(canBusiness(hr,'performance_reviews','read'),false);assert.equal(canBusiness({...hr,businessGrants:{PeopleOS:'write','HR-private':'read'}},'performance_reviews','write'),false);assert.equal(canBusiness({...hr,businessGrants:{PeopleOS:'write','HR-private':'write'}},'performance_reviews','write'),true);
 const presales={...actor,businessGrants:{PreSales:'read'}};assert.equal(canBusiness(presales,'quotes','read'),true);assert.equal(canBusiness(presales,'contacts','read'),false);
 assert.equal(businessInput('contacts',{name:'x',data:{email:'x@example.invalid'},organizationId:'other'}),null);assert.equal(businessInput('leads',{name:'x',data:{contactId:{ne:'x'},source:'site'}}),null);
});
test('original Forma conditional answers and closed date translate into the unified model',()=>{
 const settings={allowMultipleResponses:true,collectEmail:false,showProgressBar:true,accessMode:'public',closesAt:'2020-01-01T00:00:00Z'},questions=[{id:'a',type:'select',title:'Choice',options:['yes','no'],required:true},{id:'b',type:'number',title:'Amount',required:true,min:0,max:10,visibleIf:{questionId:'a',equals:'yes'}}],draft={title:'Survey',questions,settings};
 assert.equal(originalFormaDraft(draft).data.closesAt,settings.closesAt);assert.equal(originalFormaDraft({...draft,questions:[questions[1],questions[0]]}),null);assert.equal(originalFormaAnswers(draft,[{questionId:'a',value:'yes'}]),null);assert.equal(originalFormaAnswers(draft,[{questionId:'a',value:'no'},{questionId:'b',value:5}]),null);assert.deepEqual(originalFormaAnswers(draft,[{questionId:'a',value:'yes'},{questionId:'b',value:0}]),['yes','0']);
});
