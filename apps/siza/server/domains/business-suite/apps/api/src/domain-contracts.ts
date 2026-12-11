import {z} from 'zod';
import {transitionCampaign,type CampaignState} from '@saplings/sdk/growth';
const id=z.string().uuid(),short=z.string().trim().min(1).max(500),long=z.string().trim().min(1).max(12000);
const integer=(max:number)=>z.preprocess(v=>typeof v==='string'&&/^\d+$/.test(v)?Number(v):v,z.number().int().nonnegative().max(max));
const money=integer(1e12),currency=z.string().regex(/^[A-Z]{3}$/),time=z.string().datetime({offset:true}),date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);
const url=z.string().url().max(2048).refine(v=>new URL(v).protocol==='https:');
const bool=z.preprocess(v=>v==='true'?true:v==='false'?false:v,z.boolean());
const contracts:Record<string,z.ZodTypeAny>={
 advertiser_accounts:z.object({currency,accountReference:short}).strict(),
 ad_groups:z.object({campaignId:id,placement:short}).strict(),
 ads:z.object({adGroupId:id,creativeId:id,landingUrl:url}).strict(),
 creatives:z.object({contentId:id.optional(),assetUrl:url.optional(),headline:short}).strict().refine(v=>v.contentId||v.assetUrl),
 audience_rules:z.object({audienceId:id,placement:short,exclusion:short.optional(),consentRequired:bool.refine(v=>v===true)}).strict(),
 campaigns:z.object({channel:short,budgetMinor:money,currency,startAt:time,endAt:time,objective:short,advertiserAccountId:id.optional()}).strict().refine(v=>Date.parse(v.endAt)>Date.parse(v.startAt)),
 companies:z.object({website:url.optional(),industry:short.optional()}).strict(),
 contacts:z.object({email:z.string().email().max(254),companyId:id.optional(),source:short.optional(),consented:bool.optional(),company:short.optional(),name:short.optional()}).strict(),
 leads:z.object({contactId:id,source:short,score:integer(100).optional()}).strict(),
 opportunities:z.object({leadId:id.optional(),amountMinor:money,currency,probability:integer(100),expectedClose:date.optional()}).strict(),
 sales_activities:z.object({opportunityId:id,kind:z.enum(['task','meeting','email-log','call']),dueAt:time,description:long}).strict(),
 price_books:z.object({productId:id,currency,unitMinor:money}).strict(),
 quotes:z.object({opportunityId:id,amountMinor:money,currency,validUntil:date}).strict(),
 discovery_records:z.object({opportunityId:id,requirements:long,stakeholders:long,qualification:long}).strict(),
 demo_requests:z.object({opportunityId:id,presenterId:id,startAt:time,endAt:time,outcome:long.optional()}).strict().refine(v=>Date.parse(v.endAt)>Date.parse(v.startAt)),
 solution_designs:z.object({opportunityId:id,contentId:id.optional(),technicalFit:long,estimateMinor:money,currency}).strict(),
 rfp_responses:z.object({opportunityId:id,question:long,answer:long,dueAt:time,evidenceUrl:url.optional()}).strict(),
 poc_evaluations:z.object({opportunityId:id,criteria:long,milestone:short,risk:long.optional(),outcome:long.optional()}).strict(),
 proposals:z.object({opportunityId:id,currency,amountMinor:money,version:integer(10000),summary:long}).strict().refine(v=>v.version>=1),
 departments:z.object({description:long.optional()}).strict(),
 onboarding_checklists:z.object({employeeId:id,description:long,dueAt:time}).strict(),
 leave_policies:z.object({leaveType:short,annualDays:integer(366)}).strict(),
 leave_requests:z.object({employeeId:id,startDate:date,endDate:date,leaveType:short}).strict().refine(v=>v.startDate<=v.endDate),
 employee_goals:z.object({employeeId:id,target:long,dueAt:time}).strict(),
 employee_skills:z.object({employeeId:id,skill:short,level:integer(5)}).strict(),
 compensation_records:z.object({employeeId:id,currency,amountMinor:money,effectiveDate:date}).strict(),
 hr_cases:z.object({employeeId:id,category:short,description:long}).strict(),
 workforce_availability:z.object({employeeId:id,startAt:time,endAt:time}).strict().refine(v=>Date.parse(v.startAt)<Date.parse(v.endAt)),
 shift_templates:z.object({durationMinutes:integer(1440),description:long.optional()}).strict(),
 workforce_shifts:z.object({employeeId:id,projectId:id.optional(),startAt:time,endAt:time}).strict().refine(v=>Date.parse(v.startAt)<Date.parse(v.endAt)&&Date.parse(v.endAt)-Date.parse(v.startAt)<=86400000),
 time_entries:z.object({employeeId:id,shiftId:id,startAt:time,endAt:time,breakMinutes:integer(1440)}).strict().refine(v=>Date.parse(v.endAt)>Date.parse(v.startAt)&&Date.parse(v.endAt)-Date.parse(v.startAt)<=86400000&&v.breakMinutes*60000<Date.parse(v.endAt)-Date.parse(v.startAt)),
 timesheets:z.object({employeeId:id,projectId:id.optional(),startAt:time,endAt:time,minutes:integer(44640)}).strict().refine(v=>Date.parse(v.endAt)>Date.parse(v.startAt)&&v.minutes*60000<=Date.parse(v.endAt)-Date.parse(v.startAt)),
 coverage_requirements:z.object({startAt:time,endAt:time,requiredCount:integer(10000),skill:short.optional()}).strict().refine(v=>Date.parse(v.endAt)>Date.parse(v.startAt)),
 shift_swap_requests:z.object({shiftId:id,employeeId:id,targetEmployeeId:id,reason:long}).strict().refine(v=>v.employeeId!==v.targetEmployeeId),
 field_assignments:z.object({employeeId:id,projectId:id.optional(),description:long,dueAt:time}).strict()
};
const approval=new Set(['campaigns','quotes','proposals','leave_requests','workforce_shifts','time_entries','timesheets','shift_swap_requests','compensation_records']);
export function domainContract(resource:string){return Object.hasOwn(contracts,resource);}
export function validateDomainData(resource:string,data:Record<string,unknown>){return domainContract(resource)?contracts[resource].parse(Object.fromEntries(Object.entries(data).filter(([,v])=>v!==''&&v!==undefined))) as Record<string,unknown>:data;}
export function initialState(resource:string){return resource==='leads'?'new':resource==='opportunities'?'qualification':'draft';}
export function allowedState(resource:string,from:string,to:string,admin:boolean){
 if(from===to)return true;
 if(resource==='campaigns'){
  if(to==='running'&&!admin)return false;
  try{transitionCampaign({id:'campaign',state:from as CampaignState,revision:1},1,to as CampaignState);return true;}catch{return false;}
 }
 if(resource==='leads')return ({new:['qualified','disqualified'],qualified:['disqualified'],disqualified:[],converted:[]} as Record<string,string[]>)[from]?.includes(to)??false;
 if(resource==='opportunities')return ({qualification:['discovery','lost'],discovery:['proposal','lost'],proposal:['negotiation','lost'],negotiation:['won','lost'],won:[],lost:[]} as Record<string,string[]>)[from]?.includes(to)??false;
 if(resource==='proposals'&&to==='completed')return false;
 if(approval.has(resource))return (from==='draft'&&to==='pending')||(from==='pending'&&admin&&['approved','rejected'].includes(to))||(from==='rejected'&&to==='draft')||(from==='approved'&&admin&&to==='completed');
 return ({draft:['active','cancelled'],active:['completed','cancelled'],completed:[],cancelled:[]} as Record<string,string[]>)[from]?.includes(to)??false;
}
export function isApprovalResource(resource:string){return approval.has(resource);}

export function domainStoredData(resource:string,data:Record<string,unknown>){
 const legacyMeta:Record<string,string[]>={campaigns:['name','status','budget'],leads:['status'],opportunities:['name','stage','amount'],quotes:['status','amount'],leave_requests:['status']};
 return Object.fromEntries(Object.entries(data).filter(([k])=>!(legacyMeta[resource]??[]).includes(k)));
}
