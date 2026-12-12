import { z } from 'zod';
export const registry = {
  "campaigns": {
    "application": "ReachOS",
    "capability": "Marketing"
  },
  "audiences": {
    "application": "ReachOS",
    "capability": "Marketing"
  },
  "content_assets": {
    "application": "ReachOS",
    "capability": "Marketing"
  },
  "marketing_events": {
    "application": "ReachOS",
    "capability": "Marketing"
  },
  "funnels": {
    "application": "ReachOS",
    "capability": "GrowthOS"
  },
  "experiments": {
    "application": "ReachOS",
    "capability": "GrowthOS"
  },
  "attribution_models": {
    "application": "ReachOS",
    "capability": "GrowthOS"
  },
  "contacts": {
    "application": "DealOS",
    "capability": "CRM"
  },
  "leads": {
    "application": "DealOS",
    "capability": "CRM"
  },
  "opportunities": {
    "application": "DealOS",
    "capability": "CRM"
  },
  "quotes": {
    "application": "DealOS",
    "capability": "CRM"
  },
  "contracts": {
    "application": "DealOS",
    "capability": "CRM"
  },
  "partners": {
    "application": "DealOS",
    "capability": "PartnerOS"
  },
  "referrals": {
    "application": "DealOS",
    "capability": "PartnerOS"
  },
  "commissions": {
    "application": "DealOS",
    "capability": "PartnerOS"
  },
  "plans": {
    "application": "RevenueOS",
    "capability": "RevenueOS"
  },
  "subscriptions": {
    "application": "RevenueOS",
    "capability": "RevenueOS"
  },
  "invoices": {
    "application": "RevenueOS",
    "capability": "RevenueOS"
  },
  "payments": {
    "application": "RevenueOS",
    "capability": "RevenueOS"
  },
  "usage_records": {
    "application": "RevenueOS",
    "capability": "RevenueOS"
  },
  "entitlements": {
    "application": "RevenueOS",
    "capability": "RevenueOS"
  },
  "customers": {
    "application": "CareOS",
    "capability": "CareOS"
  },
  "tickets": {
    "application": "CareOS",
    "capability": "CareOS"
  },
  "sla_policies": {
    "application": "CareOS",
    "capability": "CareOS"
  },
  "onboardings": {
    "application": "CareOS",
    "capability": "SuccessOS"
  },
  "renewals": {
    "application": "CareOS",
    "capability": "SuccessOS"
  },
  "health_scores": {
    "application": "CareOS",
    "capability": "SuccessOS"
  },
  "success_plans": {
    "application": "CareOS",
    "capability": "SuccessOS"
  },
  "knowledge_articles": {
    "application": "CareOS",
    "capability": "KnowledgeOS"
  },
  "knowledge_categories": {
    "application": "CareOS",
    "capability": "KnowledgeOS"
  },
  "employees": {
    "application": "PeopleOS",
    "capability": "PeopleOS"
  },
  "leave_requests": {
    "application": "PeopleOS",
    "capability": "PeopleOS"
  },
  "performance_reviews": {
    "application": "PeopleOS",
    "capability": "PeopleOS"
  },
  "training_courses": {
    "application": "PeopleOS",
    "capability": "PeopleOS"
  },
  "training_enrollments": {
    "application": "PeopleOS",
    "capability": "PeopleOS"
  },
  "jobs": {
    "application": "PeopleOS",
    "capability": "TalentOS"
  },
  "candidates": {
    "application": "PeopleOS",
    "capability": "TalentOS"
  },
  "interviews": {
    "application": "PeopleOS",
    "capability": "TalentOS"
  },
  "offers": {
    "application": "PeopleOS",
    "capability": "TalentOS"
  },
  "capacity_plans": {
    "application": "PeopleOS",
    "capability": "WorkforceOS"
  },
  "resource_assignments": {
    "application": "PeopleOS",
    "capability": "WorkforceOS"
  },
  "accounts": {
    "application": "FinanceOS",
    "capability": "FinanceOS"
  },
  "journal_entries": {
    "application": "FinanceOS",
    "capability": "FinanceOS"
  },
  "receivables": {
    "application": "FinanceOS",
    "capability": "FinanceOS"
  },
  "payables": {
    "application": "FinanceOS",
    "capability": "FinanceOS"
  },
  "budgets": {
    "application": "FinanceOS",
    "capability": "SpendOS"
  },
  "expenses": {
    "application": "FinanceOS",
    "capability": "SpendOS"
  },
  "expense_approvals": {
    "application": "FinanceOS",
    "capability": "SpendOS"
  },
  "vendors": {
    "application": "FinanceOS",
    "capability": "ProcureOS"
  },
  "purchase_orders": {
    "application": "FinanceOS",
    "capability": "ProcureOS"
  },
  "legal_agreements": {
    "application": "GovernanceOS",
    "capability": "LegalOS"
  },
  "policy_acknowledgements": {
    "application": "GovernanceOS",
    "capability": "LegalOS"
  },
  "risks": {
    "application": "GovernanceOS",
    "capability": "TrustOS"
  },
  "controls": {
    "application": "GovernanceOS",
    "capability": "TrustOS"
  },
  "evidence_records": {
    "application": "GovernanceOS",
    "capability": "TrustOS"
  },
  "products": {
    "application": "ProductOS",
    "capability": "ProductOS"
  },
  "features": {
    "application": "ProductOS",
    "capability": "ProductOS"
  },
  "feature_requests": {
    "application": "ProductOS",
    "capability": "ProductOS"
  },
  "roadmaps": {
    "application": "ProductOS",
    "capability": "ProductOS"
  },
  "projects": {
    "application": "ProductOS",
    "capability": "ProjectOS"
  },
  "sprints": {
    "application": "ProductOS",
    "capability": "ProjectOS"
  },
  "project_tasks": {
    "application": "ProductOS",
    "capability": "ProjectOS"
  },
  "milestones": {
    "application": "ProductOS",
    "capability": "ProjectOS"
  },
  "incidents": {
    "application": "OperationsOS",
    "capability": "ServiceOS"
  },
  "changes": {
    "application": "OperationsOS",
    "capability": "ServiceOS"
  },
  "service_catalog": {
    "application": "OperationsOS",
    "capability": "ServiceOS"
  },
  "workflow_definitions": {
    "application": "OperationsOS",
    "capability": "WorkOS"
  },
  "approval_requests": {
    "application": "OperationsOS",
    "capability": "WorkOS"
  },
  "assets": {
    "application": "OperationsOS",
    "capability": "AssetOS"
  },
  "software_licenses": {
    "application": "OperationsOS",
    "capability": "AssetOS"
  },
  "metric_definitions": {
    "application": "BusinessIntelligence",
    "capability": "InsightOS"
  },
  "dashboard_definitions": {
    "application": "BusinessIntelligence",
    "capability": "InsightOS"
  },
  "saved_reports": {
    "application": "BusinessIntelligence",
    "capability": "InsightOS"
  },
  "feedback": {
    "application": "CareOS",
    "capability": "CareOS"
  },
  "tasks": {
    "application": "OperationsOS",
    "capability": "WorkOS"
  },
  "activities": {
    "application": "DealOS",
    "capability": "CRM"
  }
} as Record<string,{application:string;capability:string}>;
Object.assign(registry,{"advertiser_accounts":{"application":"ReachOS","capability":"Marketing"},"ad_groups":{"application":"ReachOS","capability":"Marketing"},"ads":{"application":"ReachOS","capability":"Marketing"},"creatives":{"application":"ReachOS","capability":"Marketing"},"audience_rules":{"application":"ReachOS","capability":"Marketing"},"companies":{"application":"DealOS","capability":"CRM"},"sales_activities":{"application":"DealOS","capability":"CRM"},"price_books":{"application":"DealOS","capability":"CRM"},"discovery_records":{"application":"DealOS","capability":"PreSales"},"demo_requests":{"application":"DealOS","capability":"PreSales"},"solution_designs":{"application":"DealOS","capability":"PreSales"},"rfp_responses":{"application":"DealOS","capability":"PreSales"},"poc_evaluations":{"application":"DealOS","capability":"PreSales"},"proposals":{"application":"DealOS","capability":"PreSales"},"departments":{"application":"PeopleOS","capability":"PeopleOS"},"onboarding_checklists":{"application":"PeopleOS","capability":"TalentOS"},"leave_policies":{"application":"PeopleOS","capability":"PeopleOS"},"employee_goals":{"application":"PeopleOS","capability":"PeopleOS"},"employee_skills":{"application":"PeopleOS","capability":"PeopleOS"},"compensation_records":{"application":"PeopleOS","capability":"PeopleOS"},"hr_cases":{"application":"PeopleOS","capability":"PeopleOS"},"workforce_availability":{"application":"PeopleOS","capability":"WorkforceOS"},"shift_templates":{"application":"PeopleOS","capability":"WorkforceOS"},"workforce_shifts":{"application":"PeopleOS","capability":"WorkforceOS"},"time_entries":{"application":"PeopleOS","capability":"WorkforceOS"},"timesheets":{"application":"PeopleOS","capability":"WorkforceOS"},"coverage_requirements":{"application":"PeopleOS","capability":"WorkforceOS"},"shift_swap_requests":{"application":"PeopleOS","capability":"WorkforceOS"},"field_assignments":{"application":"PeopleOS","capability":"WorkforceOS"}});
export const legacyFields: Record<string,string[]> = {
  "campaigns": [
    "name",
    "channel",
    "status",
    "budget"
  ],
  "content_assets": [
    "title",
    "kind",
    "status",
    "url"
  ],
  "audiences": [
    "name",
    "description",
    "segment"
  ],
  "marketing_events": [
    "contactId",
    "campaignId",
    "eventType",
    "value"
  ],
  "jobs": [
    "title",
    "department",
    "status",
    "location"
  ],
  "candidates": [
    "name",
    "email",
    "jobId",
    "stage"
  ],
  "employees": [
    "name",
    "email",
    "department",
    "status",
    "managerId"
  ],
  "leave_requests": [
    "employeeId",
    "startDate",
    "endDate",
    "status"
  ],
  "performance_reviews": [
    "employeeId",
    "period",
    "rating",
    "notes"
  ],
  "training_courses": [
    "title",
    "description",
    "status"
  ],
  "training_enrollments": [
    "employeeId",
    "courseId",
    "status"
  ],
  "contacts": [
    "name",
    "email",
    "company",
    "source"
  ],
  "leads": [
    "contactId",
    "source",
    "status",
    "score"
  ],
  "opportunities": [
    "leadId",
    "name",
    "stage",
    "amount"
  ],
  "quotes": [
    "opportunityId",
    "status",
    "amount",
    "validUntil"
  ],
  "contracts": [
    "opportunityId",
    "status",
    "signedAt"
  ],
  "customers": [
    "name",
    "email",
    "company",
    "status"
  ],
  "onboardings": [
    "customerId",
    "status",
    "ownerId"
  ],
  "tickets": [
    "customerId",
    "subject",
    "priority",
    "status"
  ],
  "sla_policies": [
    "name",
    "priority",
    "responseHours",
    "resolutionHours"
  ],
  "feedback": [
    "customerId",
    "rating",
    "comment"
  ],
  "renewals": [
    "customerId",
    "dueDate",
    "amount",
    "status"
  ],
  "tasks": [
    "title",
    "ownerId",
    "status",
    "dueDate"
  ],
  "activities": [
    "entityType",
    "entityId",
    "description",
    "actorId"
  ]
};
export const domainFor = (resource:string):string|undefined => {
  if (!Object.hasOwn(registry,resource)) return undefined;
  const {application,capability}=registry[resource];
  if(application==='ReachOS')return 'ads';
  if(application==='DealOS')return capability==='PreSales'?'presales':'crm';
  if(application==='CareOS')return 'support';
  if(application==='PeopleOS')return capability==='WorkforceOS'?'wfm':'hrms';
  return application;
};
export const knownAuthorizationDomains=new Set([...Object.keys(registry).map(domainFor).filter((d):d is string=>!!d),'lms','cms','forms','hrms-private','crm-all','presales-all','support-all','support-portal','export']);
export const actorClaims=z.object({sub:z.string().uuid(),org:z.string().uuid(),exp:z.number().int().positive()});
export type Actor={sub:string;org:string;role:string;grants:Record<string,string>;enabledDomains?:string[];planKey?:string};
export function can(actor:Actor,domain:string|undefined,action:'read'|'write'):boolean {
  if(!domain||!actor||!['read','write'].includes(action)||!['admin','editor','viewer'].includes(actor.role)||!actor.grants||typeof actor.grants!=='object'||Array.isArray(actor.grants))return false;
  if(!knownAuthorizationDomains.has(domain))return false;
  const base=domain==='hrms-private'?'hrms':domain==='crm-all'?'crm':domain==='presales-all'?'presales':['support-all','support-portal'].includes(domain)?'support':domain;
  if(actor.enabledDomains!==undefined&&base!=='export'&&(!Array.isArray(actor.enabledDomains)||!actor.enabledDomains.includes(base)))return false;
  if(actor.role==='admin')return true;
  if(!['editor','viewer'].includes(actor.role))return false;
  const grant=Object.hasOwn(actor.grants,domain)?actor.grants[domain]:undefined;
  return action==='read' ? grant==='read'||grant==='write' : actor.role==='editor'&&grant==='write';
}
export const businessInput=z.object({name:z.string().trim().min(1).max(256),status:z.string().min(1).max(64).optional(),data:z.record(z.string(),z.unknown()).optional()}).strict();
export const businessPatch=businessInput.partial().refine(v=>Object.keys(v).length>0);
export const referenceFields:Record<string,string>={contactId:'contacts',leadId:'leads',opportunityId:'opportunities',customerId:'customers',employeeId:'employees',campaignId:'campaigns',jobId:'jobs',candidateId:'candidates',subscriptionId:'subscriptions',planId:'plans',invoiceId:'invoices',projectId:'projects',vendorId:'vendors',courseId:'training_courses',managerId:'employees',targetEmployeeId:'employees',companyId:'companies',advertiserAccountId:'advertiser_accounts',adGroupId:'ad_groups',creativeId:'creatives',audienceId:'audiences',shiftId:'workforce_shifts',productId:'products',categoryId:'knowledge_categories'};
export function extractReferences(resource:string,data:Record<string,unknown>){
  return Object.entries(data).flatMap(([key,value])=>{
    if(!Object.hasOwn(referenceFields,key)||value===undefined||value===null||value==='')return [];
    if(key==='courseId'&&resource!=='training_enrollments')return [];
    if(key==='categoryId'&&resource!=='knowledge_articles')return [];
    return [{resource:referenceFields[key],id:z.string().uuid().parse(value)}];
  });
}

export const ownedResources=new Set(["contacts","leads","opportunities","quotes","contracts","tickets","onboardings","renewals","activities","companies","sales_activities","price_books","discovery_records","demo_requests","solution_designs","rfp_responses","poc_evaluations","proposals"]);
export function canAccessAllRecords(actor:Actor,resource:string,action:'read'|'write'){
 return actor.role==='admin'||can(actor,(domainFor(resource)??'unknown')+'-all',action);
}
export function ownsRecord(actor:Actor,resource:string,ownerId:string|undefined,action:'read'|'write'){
 return canResource(actor,resource,action)&&(!ownedResources.has(resource)||canAccessAllRecords(actor,resource,action)||ownerId===actor.sub);
}
export function employeePublicFields(data:Record<string,unknown>){
 return Object.fromEntries(Object.entries(data).filter(([k])=>['name','department','jobTitle','status','managerId','startDate'].includes(k)));
}
const restrictedResources=new Set(['performance_reviews','offers','candidates','interviews','leave_requests','training_enrollments','compensation_records','hr_cases','employee_goals','employee_skills','onboarding_checklists']);
export function canResource(actor:Actor,resource:string,action:'read'|'write'){
  const domainAllowed=can(actor,domainFor(resource),action)||(['quotes','contracts'].includes(resource)&&can(actor,'presales',action));
  return domainAllowed&&(!restrictedResources.has(resource)||can(actor,'hrms-private',action));
}
export function canViewInboxEvent(actor:Actor,resource:string){return ['lms','cms','forms'].includes(resource)?can(actor,resource,'read'):canResource(actor,resource,'read');}
