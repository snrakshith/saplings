import {workspaceCapabilities} from './workspace-access.ts';
import { jsonObject, validName } from './validation.ts';
import { validEmail, permits, roles } from './identity.ts';
import type { Principal } from './identity.ts';
import type { JsonObject } from './contracts.ts';

export const businessCatalog = {
  "campaigns": {
    "application": "ReachOS",
    "capability": "Marketing",
    "fields": "channel:text,budgetMinor:money,currency:currency,startAt:time,endAt:time,objective:text,advertiserAccountId:ref?"
  },
  "audiences": {
    "application": "ReachOS",
    "capability": "Marketing",
    "fields": "description:text,segment:text"
  },
  "content_assets": {
    "application": "ReachOS",
    "capability": "Marketing",
    "fields": "kind:text,url:https?"
  },
  "marketing_events": {
    "application": "ReachOS",
    "capability": "Marketing",
    "fields": "contactId:ref,campaignId:ref,eventType:text,value:money?"
  },
  "funnels": {
    "application": "ReachOS",
    "capability": "GrowthOS",
    "fields": "description:text,steps:strings"
  },
  "experiments": {
    "application": "ReachOS",
    "capability": "GrowthOS",
    "fields": "hypothesis:text,metric:text"
  },
  "attribution_models": {
    "application": "ReachOS",
    "capability": "GrowthOS",
    "fields": "method:text,description:text"
  },
  "contacts": {
    "application": "DealOS",
    "capability": "CRM",
    "fields": "email:email,companyId:ref?,company:text?,source:text?,consented:bool?"
  },
  "leads": {
    "application": "DealOS",
    "capability": "CRM",
    "fields": "contactId:ref,source:text,score:percent?"
  },
  "opportunities": {
    "application": "DealOS",
    "capability": "CRM",
    "fields": "leadId:ref?,amountMinor:money,currency:currency,probability:percent,expectedClose:date?"
  },
  "quotes": {
    "application": "DealOS",
    "capability": "CRM",
    "fields": "opportunityId:ref,amountMinor:money,currency:currency,validUntil:date"
  },
  "contracts": {
    "application": "DealOS",
    "capability": "CRM",
    "fields": "opportunityId:ref,signedAt:time?,description:text"
  },
  "partners": {
    "application": "DealOS",
    "capability": "PartnerOS",
    "fields": "email:email,category:text"
  },
  "referrals": {
    "application": "DealOS",
    "capability": "PartnerOS",
    "fields": "partnerId:ref,contactId:ref"
  },
  "commissions": {
    "application": "DealOS",
    "capability": "PartnerOS",
    "fields": "partnerId:ref,amountMinor:money,currency:currency"
  },
  "plans": {
    "application": "RevenueOS",
    "capability": "RevenueOS",
    "fields": "unitMinor:money,currency:currency,interval:text"
  },
  "subscriptions": {
    "application": "RevenueOS",
    "capability": "RevenueOS",
    "fields": "customerId:ref,planId:ref,startAt:time"
  },
  "invoices": {
    "application": "RevenueOS",
    "capability": "RevenueOS",
    "fields": "customerId:ref,subscriptionId:ref?,amountMinor:money,currency:currency,dueDate:date"
  },
  "payments": {
    "application": "RevenueOS",
    "capability": "RevenueOS",
    "fields": "invoiceId:ref,amountMinor:money,currency:currency,reference:text"
  },
  "usage_records": {
    "application": "RevenueOS",
    "capability": "RevenueOS",
    "fields": "subscriptionId:ref,quantity:int,metric:text"
  },
  "entitlements": {
    "application": "RevenueOS",
    "capability": "RevenueOS",
    "fields": "subscriptionId:ref,feature:text,quantity:int"
  },
  "customers": {
    "application": "CareOS",
    "capability": "CareOS",
    "fields": "email:email,company:text?"
  },
  "tickets": {
    "application": "CareOS",
    "capability": "CareOS",
    "fields": "customerId:ref,priority:text,description:text"
  },
  "sla_policies": {
    "application": "CareOS",
    "capability": "CareOS",
    "fields": "priority:text,responseHours:int,resolutionHours:int"
  },
  "onboardings": {
    "application": "CareOS",
    "capability": "SuccessOS",
    "fields": "customerId:ref,description:text"
  },
  "renewals": {
    "application": "CareOS",
    "capability": "SuccessOS",
    "fields": "customerId:ref,dueDate:date,amountMinor:money,currency:currency"
  },
  "health_scores": {
    "application": "CareOS",
    "capability": "SuccessOS",
    "fields": "customerId:ref,score:percent"
  },
  "success_plans": {
    "application": "CareOS",
    "capability": "SuccessOS",
    "fields": "customerId:ref,objective:text"
  },
  "knowledge_articles": {
    "application": "CareOS",
    "capability": "KnowledgeOS",
    "fields": "categoryId:ref?,body:text"
  },
  "knowledge_categories": {
    "application": "CareOS",
    "capability": "KnowledgeOS",
    "fields": "description:text"
  },
  "employees": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "email:email,department:text,jobTitle:text,managerId:ref?,startDate:date?"
  },
  "leave_requests": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "employeeId:ref,startDate:date,endDate:date,leaveType:text"
  },
  "performance_reviews": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "employeeId:ref,period:text,rating:percent,notes:text"
  },
  "training_courses": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "description:text"
  },
  "training_enrollments": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "employeeId:ref,courseId:ref"
  },
  "jobs": {
    "application": "PeopleOS",
    "capability": "TalentOS",
    "fields": "department:text,location:text"
  },
  "candidates": {
    "application": "PeopleOS",
    "capability": "TalentOS",
    "fields": "email:email,jobId:ref"
  },
  "interviews": {
    "application": "PeopleOS",
    "capability": "TalentOS",
    "fields": "candidateId:ref,startAt:time,endAt:time"
  },
  "offers": {
    "application": "PeopleOS",
    "capability": "TalentOS",
    "fields": "candidateId:ref,amountMinor:money,currency:currency"
  },
  "capacity_plans": {
    "application": "PeopleOS",
    "capability": "WorkforceOS",
    "fields": "startAt:time,endAt:time,requiredCount:int"
  },
  "resource_assignments": {
    "application": "PeopleOS",
    "capability": "WorkforceOS",
    "fields": "employeeId:ref,projectId:ref,startAt:time,endAt:time"
  },
  "accounts": {
    "application": "FinanceOS",
    "capability": "FinanceOS",
    "fields": "accountCode:text,accountType:text,currency:currency"
  },
  "journal_entries": {
    "application": "FinanceOS",
    "capability": "FinanceOS",
    "fields": "debitAccountId:ref,creditAccountId:ref,amountMinor:money,currency:currency,description:text"
  },
  "receivables": {
    "application": "FinanceOS",
    "capability": "FinanceOS",
    "fields": "customerId:ref,amountMinor:money,currency:currency,dueDate:date"
  },
  "payables": {
    "application": "FinanceOS",
    "capability": "FinanceOS",
    "fields": "vendorId:ref,amountMinor:money,currency:currency,dueDate:date"
  },
  "budgets": {
    "application": "FinanceOS",
    "capability": "SpendOS",
    "fields": "amountMinor:money,currency:currency,startDate:date,endDate:date"
  },
  "expenses": {
    "application": "FinanceOS",
    "capability": "SpendOS",
    "fields": "employeeId:ref,amountMinor:money,currency:currency,description:text"
  },
  "expense_approvals": {
    "application": "FinanceOS",
    "capability": "SpendOS",
    "fields": "expenseId:ref,description:text"
  },
  "vendors": {
    "application": "FinanceOS",
    "capability": "ProcureOS",
    "fields": "email:email,category:text"
  },
  "purchase_orders": {
    "application": "FinanceOS",
    "capability": "ProcureOS",
    "fields": "vendorId:ref,amountMinor:money,currency:currency"
  },
  "legal_agreements": {
    "application": "GovernanceOS",
    "capability": "LegalOS",
    "fields": "counterparty:text,body:text"
  },
  "policy_acknowledgements": {
    "application": "GovernanceOS",
    "capability": "LegalOS",
    "fields": "employeeId:ref,policy:text,acknowledgedAt:time"
  },
  "risks": {
    "application": "GovernanceOS",
    "capability": "TrustOS",
    "fields": "description:text,likelihood:percent,impact:percent"
  },
  "controls": {
    "application": "GovernanceOS",
    "capability": "TrustOS",
    "fields": "riskId:ref,description:text"
  },
  "evidence_records": {
    "application": "GovernanceOS",
    "capability": "TrustOS",
    "fields": "controlId:ref,description:text,evidenceUrl:https?"
  },
  "products": {
    "application": "ProductOS",
    "capability": "ProductOS",
    "fields": "description:text"
  },
  "features": {
    "application": "ProductOS",
    "capability": "ProductOS",
    "fields": "productId:ref,description:text"
  },
  "feature_requests": {
    "application": "ProductOS",
    "capability": "ProductOS",
    "fields": "productId:ref,description:text"
  },
  "roadmaps": {
    "application": "ProductOS",
    "capability": "ProductOS",
    "fields": "productId:ref,targetDate:date,description:text"
  },
  "projects": {
    "application": "ProductOS",
    "capability": "ProjectOS",
    "fields": "description:text,startDate:date,endDate:date"
  },
  "sprints": {
    "application": "ProductOS",
    "capability": "ProjectOS",
    "fields": "projectId:ref,startDate:date,endDate:date"
  },
  "project_tasks": {
    "application": "ProductOS",
    "capability": "ProjectOS",
    "fields": "projectId:ref,description:text,dueDate:date?"
  },
  "milestones": {
    "application": "ProductOS",
    "capability": "ProjectOS",
    "fields": "projectId:ref,targetDate:date"
  },
  "incidents": {
    "application": "OperationsOS",
    "capability": "ServiceOS",
    "fields": "severity:text,description:text"
  },
  "changes": {
    "application": "OperationsOS",
    "capability": "ServiceOS",
    "fields": "description:text,startAt:time,endAt:time"
  },
  "service_catalog": {
    "application": "OperationsOS",
    "capability": "ServiceOS",
    "fields": "description:text"
  },
  "workflow_definitions": {
    "application": "OperationsOS",
    "capability": "WorkOS",
    "fields": "steps:strings,description:text"
  },
  "approval_requests": {
    "application": "OperationsOS",
    "capability": "WorkOS",
    "fields": "description:text,resourceId:text"
  },
  "assets": {
    "application": "OperationsOS",
    "capability": "AssetOS",
    "fields": "serial:text,category:text"
  },
  "software_licenses": {
    "application": "OperationsOS",
    "capability": "AssetOS",
    "fields": "assetId:ref?,seats:int,expiry:date"
  },
  "metric_definitions": {
    "application": "BusinessIntelligence",
    "capability": "InsightOS",
    "fields": "unit:text,description:text"
  },
  "dashboard_definitions": {
    "application": "BusinessIntelligence",
    "capability": "InsightOS",
    "fields": "metricIds:strings,description:text"
  },
  "saved_reports": {
    "application": "BusinessIntelligence",
    "capability": "InsightOS",
    "fields": "description:text,period:text"
  },
  "feedback": {
    "application": "CareOS",
    "capability": "CareOS",
    "fields": "customerId:ref,rating:percent,comment:text"
  },
  "tasks": {
    "application": "OperationsOS",
    "capability": "WorkOS",
    "fields": "description:text,dueDate:date?"
  },
  "activities": {
    "application": "DealOS",
    "capability": "CRM",
    "fields": "entityType:text,entityId:text,description:text"
  },
  "advertiser_accounts": {
    "application": "ReachOS",
    "capability": "Marketing",
    "fields": "currency:currency,accountReference:text"
  },
  "ad_groups": {
    "application": "ReachOS",
    "capability": "Marketing",
    "fields": "campaignId:ref,placement:text"
  },
  "ads": {
    "application": "ReachOS",
    "capability": "Marketing",
    "fields": "adGroupId:ref,creativeId:ref,landingUrl:https"
  },
  "creatives": {
    "application": "ReachOS",
    "capability": "Marketing",
    "fields": "contentId:ref?,assetUrl:https?,headline:text"
  },
  "audience_rules": {
    "application": "ReachOS",
    "capability": "Marketing",
    "fields": "audienceId:ref,placement:text,exclusion:text?,consentRequired:bool"
  },
  "companies": {
    "application": "DealOS",
    "capability": "CRM",
    "fields": "website:https?,industry:text?"
  },
  "sales_activities": {
    "application": "DealOS",
    "capability": "CRM",
    "fields": "opportunityId:ref,kind:text,dueAt:time,description:text"
  },
  "price_books": {
    "application": "DealOS",
    "capability": "CRM",
    "fields": "productId:ref,currency:currency,unitMinor:money"
  },
  "discovery_records": {
    "application": "DealOS",
    "capability": "PreSales",
    "fields": "opportunityId:ref,requirements:text,stakeholders:text,qualification:text"
  },
  "demo_requests": {
    "application": "DealOS",
    "capability": "PreSales",
    "fields": "opportunityId:ref,presenterId:text,startAt:time,endAt:time,outcome:text?"
  },
  "solution_designs": {
    "application": "DealOS",
    "capability": "PreSales",
    "fields": "opportunityId:ref,contentId:ref?,technicalFit:text,estimateMinor:money,currency:currency"
  },
  "rfp_responses": {
    "application": "DealOS",
    "capability": "PreSales",
    "fields": "opportunityId:ref,question:text,answer:text,dueAt:time,evidenceUrl:https?"
  },
  "poc_evaluations": {
    "application": "DealOS",
    "capability": "PreSales",
    "fields": "opportunityId:ref,criteria:text,milestone:text,risk:text?,outcome:text?"
  },
  "proposals": {
    "application": "DealOS",
    "capability": "PreSales",
    "fields": "opportunityId:ref,currency:currency,amountMinor:money,version:int,summary:text"
  },
  "departments": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "description:text?"
  },
  "onboarding_checklists": {
    "application": "PeopleOS",
    "capability": "TalentOS",
    "fields": "employeeId:ref,description:text,dueAt:time"
  },
  "leave_policies": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "leaveType:text,annualDays:int"
  },
  "employee_goals": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "employeeId:ref,target:text,dueAt:time"
  },
  "employee_skills": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "employeeId:ref,skill:text,level:int"
  },
  "compensation_records": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "employeeId:ref,currency:currency,amountMinor:money,effectiveDate:date"
  },
  "hr_cases": {
    "application": "PeopleOS",
    "capability": "PeopleOS",
    "fields": "employeeId:ref,category:text,description:text"
  },
  "workforce_availability": {
    "application": "PeopleOS",
    "capability": "WorkforceOS",
    "fields": "employeeId:ref,startAt:time,endAt:time"
  },
  "shift_templates": {
    "application": "PeopleOS",
    "capability": "WorkforceOS",
    "fields": "durationMinutes:int,description:text?"
  },
  "workforce_shifts": {
    "application": "PeopleOS",
    "capability": "WorkforceOS",
    "fields": "employeeId:ref,projectId:ref?,startAt:time,endAt:time"
  },
  "time_entries": {
    "application": "PeopleOS",
    "capability": "WorkforceOS",
    "fields": "employeeId:ref,shiftId:ref,startAt:time,endAt:time,breakMinutes:int"
  },
  "timesheets": {
    "application": "PeopleOS",
    "capability": "WorkforceOS",
    "fields": "employeeId:ref,projectId:ref?,startAt:time,endAt:time,minutes:int"
  },
  "coverage_requirements": {
    "application": "PeopleOS",
    "capability": "WorkforceOS",
    "fields": "startAt:time,endAt:time,requiredCount:int,skill:text?"
  },
  "shift_swap_requests": {
    "application": "PeopleOS",
    "capability": "WorkforceOS",
    "fields": "shiftId:ref,employeeId:ref,targetEmployeeId:ref,reason:text"
  },
  "field_assignments": {
    "application": "PeopleOS",
    "capability": "WorkforceOS",
    "fields": "employeeId:ref,projectId:ref?,description:text,dueAt:time"
  }
} as const;
export type BusinessResource = keyof typeof businessCatalog;
export const businessCapabilities = [...new Set(Object.values(businessCatalog).map(x => x.capability)), 'HR-private','ConsentOS','ComplianceOS'] as readonly string[];
export const businessGrantKeys = [...businessCapabilities,...workspaceCapabilities,'CRM-all','PreSales-all','CareOS-all'] as readonly string[];
export const entitlementCapabilities = [...businessCapabilities.filter(x=>x!=='HR-private'),...workspaceCapabilities] as readonly string[];
export const isBusinessResource = (v: unknown): v is BusinessResource => typeof v === 'string' && Object.hasOwn(businessCatalog, v);
const restricted = new Set(['performance_reviews','offers','candidates','interviews','leave_requests','training_enrollments','compensation_records','hr_cases','employee_goals','employee_skills','onboarding_checklists','employees']);
const owned = new Set(['contacts','leads','opportunities','quotes','contracts','tickets','onboardings','renewals','activities','companies','sales_activities','price_books','discovery_records','demo_requests','solution_designs','rfp_responses','poc_evaluations','proposals']);
export const isBusinessAdmin = (actor: Principal) => actor.role === 'owner' || actor.role === 'admin';
const grantAllows=(actor:Principal,key:string,action:'read'|'write')=>actor.businessGrants?.[key]==='write'||action==='read'&&actor.businessGrants?.[key]==='read';
export const ownsBusinessRecord = (actor: Principal, resource: BusinessResource, ownerId: string,action:'read'|'write'='read') => isBusinessResource(resource)&&canBusiness(actor,resource,action)&&(isBusinessAdmin(actor)||!owned.has(resource)||ownerId===actor.userId||grantAllows(actor,businessCatalog[resource].capability+'-all',action));
export function canBusiness(actor: Principal, resource: BusinessResource, action: 'read' | 'write'): boolean {
  if (!isBusinessResource(resource)||!roles.includes(actor.role)||!['read','write'].includes(action)||!permits(actor.role, action)||actor.businessGrants!==undefined&&(!jsonObject(actor.businessGrants)||Object.values(actor.businessGrants).some(v=>v!=='read'&&v!=='write'))) return false;
  if (isBusinessAdmin(actor)) return true;
  const allowed = (key: string) => actor.businessGrants?.[key] === 'write' || (action === 'read' && actor.businessGrants?.[key] === 'read');
  return (allowed(businessCatalog[resource].capability)||(['quotes','contracts'].includes(resource)&&allowed('PreSales'))) && (!restricted.has(resource) || allowed('HR-private'));
}
export const referenceFields: Readonly<Record<string, BusinessResource>> = {
  "contactId": "contacts",
  "leadId": "leads",
  "opportunityId": "opportunities",
  "customerId": "customers",
  "employeeId": "employees",
  "campaignId": "campaigns",
  "jobId": "jobs",
  "candidateId": "candidates",
  "subscriptionId": "subscriptions",
  "planId": "plans",
  "invoiceId": "invoices",
  "projectId": "projects",
  "vendorId": "vendors",
  "courseId": "training_courses",
  "managerId": "employees",
  "targetEmployeeId": "employees",
  "companyId": "companies",
  "advertiserAccountId": "advertiser_accounts",
  "adGroupId": "ad_groups",
  "creativeId": "creatives",
  "audienceId": "audiences",
  "shiftId": "workforce_shifts",
  "productId": "products",
  "categoryId": "knowledge_categories",
  "partnerId": "partners",
  "expenseId": "expenses",
  "riskId": "risks",
  "controlId": "controls",
  "assetId": "assets",
  "contentId": "content_assets",
  "debitAccountId": "accounts",
  "creditAccountId": "accounts"
};
export interface BusinessRecord { id: string; resource: BusinessResource; name: string; ownerId: string; state: string; data: JsonObject; revision: number; updatedAt: string }
export function businessInput(resource: BusinessResource, body: unknown): { name: string; data: JsonObject } | null {
  if (!isBusinessResource(resource)||!jsonObject(body)||Object.keys(body).some(k=>!['name','data'].includes(k)) || typeof body.name !== 'string' || !body.name.trim() || body.name.length > 256 || !jsonObject(body.data)) return null;
  const data = body.data;
  const definitions = businessCatalog[resource].fields.split(',').map(x => x.split(':'));
  if (Object.keys(data).some(k => !definitions.some(([key]) => k === key))) return null;
  for (const [key, rule] of definitions) {
    const optional = rule.endsWith('?'), kind = rule.replace(/\?$/, ''), value = data[key];
    if (optional && value === undefined) continue;
    const text = typeof value === 'string' && !!value.trim() && value.length <= 12000;
    const integer = typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1e12;
    let valid = false;
    if (kind === 'text') valid = text;
    if (kind === 'email') valid = validEmail(value);
    if (kind === 'ref') valid = validName(value);
    if (kind === 'bool') valid = typeof value === 'boolean';
    if (kind === 'money' || kind === 'int') valid = integer;
    if (kind === 'percent') valid = integer && Number(value) <= 100;
    if (kind === 'currency') valid = typeof value === 'string' && /^[A-Z]{3}$/.test(value);
    if (kind === 'time') valid = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
    if (kind === 'date') valid = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
    if (kind === 'https') { try { const u = new URL(String(value)); valid = typeof value === 'string' && value.length <= 2048 && u.protocol === 'https:' && !u.username && !u.password; } catch {} }
    if (kind === 'strings') valid = Array.isArray(value) && value.length > 0 && value.length <= 100 && value.every(v => typeof v === 'string' && !!v.trim() && v.length <= 500);
    if (!valid) return null;
  }
  if (typeof data.startAt === 'string' && typeof data.endAt === 'string' && Date.parse(data.startAt) >= Date.parse(data.endAt)) return null;
  if (typeof data.startDate === 'string' && typeof data.endDate === 'string' && data.startDate > data.endDate) return null;
  if (resource === 'creatives' && !data.contentId && !data.assetUrl) return null;
  if (resource === 'audience_rules' && data.consentRequired !== true) return null;
  if (resource === 'journal_entries' && (data.debitAccountId === data.creditAccountId || !data.amountMinor)) return null;
  if (resource === 'shift_swap_requests' && data.employeeId === data.targetEmployeeId) return null;
  if (resource === 'tickets' && !['low','normal','high','urgent'].includes(String(data.priority))) return null;
  if (resource === 'proposals' && (Number(data.version) < 1||Number(data.version)>10000)) return null;
  if(resource==='workforce_shifts'||resource==='time_entries'){const duration=Date.parse(String(data.endAt))-Date.parse(String(data.startAt));if(duration>86400000||resource==='time_entries'&&Number(data.breakMinutes)*60000>=duration)return null;}
  if(resource==='timesheets'&&(Number(data.minutes)>44640||Number(data.minutes)*60000>Date.parse(String(data.endAt))-Date.parse(String(data.startAt))))return null;
  if(resource==='leave_policies'&&Number(data.annualDays)>366||resource==='employee_skills'&&Number(data.level)>5||resource==='shift_templates'&&Number(data.durationMinutes)>1440||resource==='coverage_requirements'&&Number(data.requiredCount)>10000)return null;
  return { name: body.name.trim(), data };
}
const approvals = new Set(['campaigns','quotes','proposals','leave_requests','workforce_shifts','time_entries','timesheets','shift_swap_requests','compensation_records','expenses','expense_approvals','purchase_orders','journal_entries','approval_requests']);
export function initialBusinessState(resource: BusinessResource): string { return resource === 'leads' ? 'new' : resource === 'opportunities' ? 'qualification' : resource === 'tickets' ? 'open' : 'draft'; }
export function businessTransitions(resource: BusinessResource, state: string, admin: boolean): string[] {
  if(resource==='knowledge_articles')return ({draft:['published','archived'],published:['draft','archived'],archived:[],active:['published','archived'],completed:['published','archived']} as Record<string,string[]>)[state]??[];
  if (resource === 'tickets') return ({open:['pending','resolved'],pending:['open','resolved'],resolved:['open','closed'],closed:['open']} as Record<string,string[]>)[state]??[];
  if (resource === 'leads') return ({new:['qualified','disqualified'],qualified:['disqualified'],disqualified:[],converted:[]} as Record<string,string[]>)[state] ?? [];
  if (resource === 'opportunities') return ({qualification:['discovery','lost'],discovery:['proposal','lost'],proposal:['negotiation','lost'],negotiation:['won','lost'],won:[],lost:[]} as Record<string,string[]>)[state] ?? [];
  if(resource==='proposals')return ({draft:['pending'],pending:admin?['approved','rejected']:[],rejected:['draft'],approved:[],completed:[]} as Record<string,string[]>)[state]??[];
  if (resource === 'campaigns') return ({draft:['pending'],pending:admin?['approved','rejected']:[],rejected:['draft'],approved:admin?['running']:[],running:admin?['paused','completed']:[],paused:admin?['running','completed']:[]} as Record<string,string[]>)[state] ?? [];
  if (approvals.has(resource)) return ({draft:['pending'],pending:admin?['approved','rejected']:[],rejected:['draft'],approved:admin?['completed']:[]} as Record<string,string[]>)[state] ?? [];
  return ({draft:['active','cancelled'],active:['completed','cancelled'],completed:[],cancelled:[]} as Record<string,string[]>)[state] ?? [];
}
export const businessEditable = (resource: BusinessResource, state: string) => resource==='knowledge_articles'?['draft','active'].includes(state):approvals.has(resource) ? ['draft','rejected'].includes(state) : !['completed','cancelled','won','lost','converted','disqualified','closed'].includes(state);
