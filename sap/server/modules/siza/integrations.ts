import {randomUUID} from 'node:crypto';
import {requireWorkspace} from './workspace-access.ts';
import {integrationFingerprint} from './integration-policy.mjs';
import type {Db,Collection} from 'mongodb';
import type {Principal} from '../../../shared/identity.ts';
import type {JsonObject} from '../../../shared/contracts.ts';
import {businessCatalog,businessInput} from '../../../shared/business.ts';
import type {BusinessResource} from '../../../shared/business.ts';
import {publicationBlocks,normalizeQuestions} from '../../../shared/content.ts';
import type {Repositories} from '../../db/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
type Kind='form-lead'|'form-ticket'|'cms-knowledge'|'crm-customer'|'crm-discovery'|'hr-member-link'|'hr-training'|'hr-training-sync';
interface EmployeeLink {tenantId:string;employeeId:string;userId:string}
interface Training {tenantId:string;id:string;employeeId:string;userId:string;courseId:string;revision:number;status:'requested'|'completed';certificateId?:string;completedAt?:string}
interface Receipt {tenantId:string;id:string;kind:Kind;source:string;input:JsonObject;fingerprint?:string;result:JsonObject;createdAt:Date}
export class SizaIntegrations{
 readonly receipts:Collection<Receipt>;readonly links:Collection<EmployeeLink>;readonly training:Collection<Training>;
 constructor(db:Db){this.receipts=db.collection<Receipt>('sap_siza_integration_receipts');this.links=db.collection<EmployeeLink>('sap_siza_employee_links');this.training=db.collection<Training>('sap_siza_training_links');}
 async initialize(){await Promise.all([this.receipts.createIndex({tenantId:1,kind:1,source:1},{unique:true}),this.links.createIndex({tenantId:1,employeeId:1},{unique:true}),this.links.createIndex({tenantId:1,userId:1},{unique:true}),this.training.createIndex({tenantId:1,id:1},{unique:true})]);}
 async list(actor:Principal){if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');return this.receipts.find({tenantId:actor.tenantId},{projection:{tenantId:0,_id:0,input:0}}).sort({createdAt:-1,id:1}).limit(100).toArray();}
 async campaignAttribution(actor:Principal,repos:Repositories,campaignId:string){
  if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');
  for(const resource of ['campaigns','marketing_events','contacts','leads','opportunities'] as const)await repos.business.entitlements.require(actor.tenantId,businessCatalog[resource].capability);
  const campaign=await repos.business.get(actor,'campaigns',campaignId);
  const rows=repos.business.rows,tenantId=actor.tenantId,limit=1000;
  const events=await rows.find({tenantId,resource:'marketing_events','data.campaignId':{$eq:campaign.id},state:{$nin:['cancelled','archived']}},transactionOptions()).limit(limit+1).toArray();
  if(events.length>limit)throw new HttpError(409,'report_limit_exceeded');
  const ids=[...new Set(events.map(e=>String(e.data.contactId)))];
  const contacts=await rows.find({tenantId,resource:'contacts',id:{$in:ids},'data.consented':true,state:{$nin:['cancelled','disqualified','archived']}},transactionOptions()).limit(limit+1).toArray();
  const eligible=new Set(contacts.map(c=>c.id));
  const leads=await rows.find({tenantId,resource:'leads','data.contactId':{$in:[...eligible]},state:{$ne:'disqualified'}},transactionOptions()).limit(limit+1).toArray();
  if(leads.length>limit)throw new HttpError(409,'report_limit_exceeded');
  const won=await rows.find({tenantId,resource:'opportunities',state:'won','data.leadId':{$in:leads.map(l=>l.id)}},transactionOptions()).limit(limit+1).toArray();
  if(won.length>limit)throw new HttpError(409,'report_limit_exceeded');
  const currencyTotals=new Map<string,number>();
  for(const row of won){const currency=String(row.data.currency),amount=Number(row.data.amountMinor),total=(currencyTotals.get(currency)??0)+amount;if(!Number.isSafeInteger(amount)||amount<0||!Number.isSafeInteger(total))throw new HttpError(409,'report_amount_invalid');currencyTotals.set(currency,total);}
  const types=new Map<string,number>();let eligibleEvents=0;
  for(const event of events)if(eligible.has(String(event.data.contactId))){eligibleEvents++;const type=String(event.data.eventType);types.set(type,(types.get(type)??0)+1);}
  return {campaignId:campaign.id,basis:'consented-contact-association',causalAttribution:false,eligibleEvents,eligibleContacts:eligible.size,linkedLeads:leads.length,linkedWonOpportunities:won.length,eventTypes:[...types].map(([type,count])=>({type,count})),associatedRevenue:[...currencyTotals].map(([currency,amountMinor])=>({currency,amountMinor}))};
 }
 async payrollPreview(actor:Principal,repos:Repositories,start:number,end:number){
  if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');
  await repos.business.entitlements.require(actor.tenantId,businessCatalog.timesheets.capability);
  const rows=await repos.business.rows.find({tenantId:actor.tenantId,resource:'timesheets',state:'completed'}).limit(1001).toArray();
  if(rows.length>1000)throw new HttpError(409,'report_limit_exceeded');
  const items=rows.filter(x=>Date.parse(String(x.data.startAt))>=start&&Date.parse(String(x.data.endAt))<=end).map(x=>({id:x.id,employeeId:x.data.employeeId,projectId:x.data.projectId,startAt:x.data.startAt,endAt:x.data.endAt,minutes:x.data.minutes}));
  return {mode:'preview_only',items,totalMinutes:items.reduce((n,x)=>n+Number(x.minutes),0)};
 }
 async run(actor:Principal,repos:Repositories,kind:Kind,input:JsonObject){
  if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');
  const source=kind.startsWith('form-')?String(input.formId)+':'+String(input.responseId):kind==='cms-knowledge'?String(input.documentId)+':'+String(input.revision):kind==='hr-member-link'?String(input.employeeId):kind==='hr-training'?String(input.employeeId)+':'+String(input.courseId)+':'+String(input.revision):kind==='hr-training-sync'?String(input.assignmentId):String(input.opportunityId);
  const resources:Record<Kind,BusinessResource[]>={'form-lead':['contacts','leads'],'form-ticket':['customers','tickets'],'cms-knowledge':['knowledge_articles'],'crm-customer':['opportunities','leads','contacts','customers','onboardings'],'crm-discovery':['opportunities','discovery_records'],'hr-member-link':['employees'],'hr-training':['employees'],'hr-training-sync':['employees']};
  // Business fence serializes conversion and receipt creation across workers.
  await repos.business.fence(actor.tenantId);
  for(const resource of resources[kind])await repos.business.entitlements.require(actor.tenantId,businessCatalog[resource].capability);
  if(kind.startsWith('form-'))await requireWorkspace(repos,actor,'Forma','read');
  if(kind==='cms-knowledge')await requireWorkspace(repos,actor,'CMS','read');
  if(kind==='hr-training'||kind==='hr-training-sync')await requireWorkspace(repos,actor,'LMS','read');
  const fingerprint=integrationFingerprint(input);
  const prior=await this.receipts.findOne({tenantId:actor.tenantId,kind,source:{$eq:source}},transactionOptions());
  if(prior){
   if((prior.fingerprint??integrationFingerprint(prior.input))!==fingerprint||integrationFingerprint(prior.input)!==fingerprint)throw new HttpError(409,'integration_input_conflict');
   return {id:prior.id,...prior.result,replayed:true};
  }
  const create=async(resource:BusinessResource,name:string,data:JsonObject)=>{
   const checked=businessInput(resource,{name,data});if(!checked)throw new HttpError(400,'invalid_mapped_data');return repos.business.create(actor,resource,checked);
  };
  let result:JsonObject;
  if(kind==='form-lead'||kind==='form-ticket'){
   const form=await repos.siza.get(actor.tenantId,'forma',String(input.formId));
   const response=await repos.siza.submission(actor.tenantId,String(input.formId),String(input.responseId));
   if(!form||!response)throw new HttpError(404,'submission_not_found');
   const value=(index:unknown)=>response.answers[Number(index)]?.trim()??'';
   if(kind==='form-lead'){
    const snapshot=await repos.siza.historicalRevision(actor.tenantId,'forma',form.id,response.formRevision);
    const questions=normalizeQuestions(snapshot?.data.questions);
    const consent=questions?.[Number(input.consentIndex)],emailQuestion=questions?.[Number(input.emailIndex)];
    const explicitLegacyConsent=snapshot?.data.collectEmail===true&&snapshot.data.consentQuestion===Number(input.consentIndex)&&consent?.required===true&&!consent.showWhen&&['radio','select'].includes(consent.kind)&&consent.options?.length===2&&consent.options.some(x=>x.toLowerCase()==='yes')&&consent.options.some(x=>x.toLowerCase()==='no')&&emailQuestion?.kind==='email'&&emailQuestion.required&&!emailQuestion.showWhen;
    if(!questions||(!explicitLegacyConsent&&consent?.purpose!=='marketing-consent')||value(input.consentIndex).toLowerCase()!=='yes')throw new HttpError(409,'marketing_consent_required');
    const name=value(input.nameIndex),email=value(input.emailIndex).toLowerCase();
    const existing=await repos.business.rows.findOne({tenantId:actor.tenantId,resource:'contacts','data.email':{$eq:email},state:{$nin:['cancelled','disqualified']}},transactionOptions());
    const contact=existing??await create('contacts',name,{email,source:'forma',consented:true});
    const lead=await create('leads',name,{contactId:contact.id,source:'forma'});
    result={contactId:contact.id,leadId:lead.id,responseId:response.id,consentRevision:response.formRevision};
   }else{
    const customer=await repos.business.get(actor,'customers',String(input.customerId));
    const ticket=await create('tickets',value(input.nameIndex),{customerId:customer.id,priority:String(input.priority),description:value(input.descriptionIndex)});
    result={ticketId:ticket.id,responseId:response.id};
   }
  }else if(kind==='cms-knowledge'){
   const document=await repos.siza.get(actor.tenantId,'cms',String(input.documentId));
   if(!document||document.state!=='published'||document.revision!==input.revision)throw new HttpError(409,'publication_revision_conflict');
   const article=await create('knowledge_articles',document.name,{body:publicationBlocks(document.data).map(b=>b.text).join('\n'),...(input.categoryId?{categoryId:String(input.categoryId)}:{})});
   result={articleId:article.id,documentId:document.id};
  }else if(kind==='crm-discovery'){
   const opportunity=await repos.business.get(actor,'opportunities',String(input.opportunityId));
   if(!['discovery','proposal','negotiation'].includes(opportunity.state))throw new HttpError(409,'qualified_opportunity_required');
   const discovery=await create('discovery_records',opportunity.name,{opportunityId:opportunity.id,requirements:String(input.requirements),stakeholders:String(input.stakeholders),qualification:String(input.qualification)});
   result={discoveryId:discovery.id};
  }else if(kind==='hr-member-link'||kind==='hr-training'){
   const employee=await repos.business.get(actor,'employees',String(input.employeeId));
   if(employee.state!=='active')throw new HttpError(409,'active_employee_required');
   const existing=await this.links.findOne({tenantId:actor.tenantId,employeeId:employee.id},transactionOptions());
   const userId=kind==='hr-member-link'?String(input.userId):existing?.userId;
   const member=(await repos.identity.members(actor.tenantId)).find(m=>m.active&&m.userId===userId&&m.email.toLowerCase()===String(employee.data.email).toLowerCase());
   if(!member)throw new HttpError(409,'employee_member_email_match_required');
   if(kind==='hr-member-link'){
    if(existing&&existing.userId!==member.userId)throw new HttpError(409,'link_conflict');
    await this.links.updateOne({tenantId:actor.tenantId,employeeId:employee.id},{$setOnInsert:{tenantId:actor.tenantId,employeeId:employee.id,userId:member.userId}},{...transactionOptions(),upsert:true});
    result={linked:true,employeeId:employee.id,userId:member.userId};
   }else{
    const course=await repos.siza.get(actor.tenantId,'lms',String(input.courseId));
    if(!course||course.state!=='published'||course.revision!==input.revision)throw new HttpError(409,'course_revision_conflict');
    await repos.learning.approve(actor,course.id,member.userId);
    const assignmentId=randomUUID();await this.training.insertOne({tenantId:actor.tenantId,id:assignmentId,employeeId:employee.id,userId:member.userId,courseId:course.id,revision:course.revision,status:'requested'},transactionOptions());
    result={assignmentId,revision:course.revision,status:'requested'};
   }
  }else if(kind==='hr-training-sync'){
   const assignment=await this.training.findOne({tenantId:actor.tenantId,id:{$eq:String(input.assignmentId)}},transactionOptions());
   if(!assignment)throw new HttpError(404,'assignment_not_found');
   const cert=await repos.learning.certificates.findOne({tenantId:actor.tenantId,courseId:assignment.courseId,userId:assignment.userId,courseRevision:assignment.revision,revoked:{$ne:true}},transactionOptions());
   if(!cert||Date.parse(cert.expiresAt??new Date(Date.parse(cert.at)+365*86400000).toISOString())<=Date.now())throw new HttpError(409,'certificate_required');
   await this.training.updateOne({tenantId:actor.tenantId,id:assignment.id},{$set:{status:'completed',certificateId:cert.id,completedAt:cert.at}},transactionOptions());
   result={assignmentId:assignment.id,status:'completed',certificateId:cert.id};
  }else{
   const opportunity=await repos.business.get(actor,'opportunities',String(input.opportunityId));
   if(opportunity.state!=='won'||typeof opportunity.data.leadId!=='string')throw new HttpError(409,'won_opportunity_required');
   const lead=await repos.business.get(actor,'leads',opportunity.data.leadId);
   const contact=await repos.business.get(actor,'contacts',String(lead.data.contactId));
   const existing=await repos.business.rows.findOne({tenantId:actor.tenantId,resource:'customers','data.email':{$eq:String(contact.data.email)},state:{$ne:'cancelled'}},transactionOptions());
   const customer=existing??await create('customers',contact.name,{email:String(contact.data.email),...(typeof contact.data.company==='string'?{company:contact.data.company}:{})});
   const onboarding=await create('onboardings','Onboard '+customer.name,{customerId:customer.id,description:'Customer handoff from won opportunity '+opportunity.id});
   result={customerId:customer.id,onboardingId:onboarding.id,opportunityId:opportunity.id};
  }
  const id=randomUUID();await this.receipts.insertOne({tenantId:actor.tenantId,id,kind,source,input,fingerprint,result,createdAt:new Date()},transactionOptions());return {id,...result,replayed:false};
 }
}
