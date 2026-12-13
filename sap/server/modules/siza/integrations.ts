import {randomUUID} from 'node:crypto';
import type {Db,Collection} from 'mongodb';
import type {Principal} from '../../../shared/identity.ts';
import type {JsonObject} from '../../../shared/contracts.ts';
import {businessInput} from '../../../shared/business.ts';
import type {BusinessResource} from '../../../shared/business.ts';
import {publicationBlocks} from '../../../shared/content.ts';
import type {Repositories} from '../../db/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
type Kind='form-lead'|'form-ticket'|'cms-knowledge'|'crm-customer';
interface Receipt {tenantId:string;id:string;kind:Kind;source:string;input:JsonObject;result:JsonObject;createdAt:Date}
export class SizaIntegrations{
 readonly receipts:Collection<Receipt>;
 constructor(db:Db){this.receipts=db.collection<Receipt>('sap_siza_integration_receipts');}
 async initialize(){await this.receipts.createIndex({tenantId:1,kind:1,source:1},{unique:true});}
 async list(actor:Principal){if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');return this.receipts.find({tenantId:actor.tenantId},{projection:{tenantId:0,_id:0,input:0}}).sort({createdAt:-1,id:1}).limit(100).toArray();}
 async run(actor:Principal,repos:Repositories,kind:Kind,input:JsonObject){
  if(!['owner','admin'].includes(actor.role))throw new HttpError(403,'forbidden');
  const source=kind.startsWith('form-')?String(input.formId)+':'+String(input.responseId):kind==='cms-knowledge'?String(input.documentId)+':'+String(input.revision):String(input.opportunityId);
  // Business fence serializes conversion and receipt creation across workers.
  await repos.business.fence(actor.tenantId);
  const prior=await this.receipts.findOne({tenantId:actor.tenantId,kind,source:{$eq:source}},transactionOptions());
  if(prior){
   if(JSON.stringify(Object.entries(prior.input).sort())!==JSON.stringify(Object.entries(input).sort()))throw new HttpError(409,'integration_input_conflict');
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
    const name=value(input.nameIndex),email=value(input.emailIndex).toLowerCase();
    const existing=await repos.business.rows.findOne({tenantId:actor.tenantId,resource:'contacts','data.email':{$eq:email},state:{$nin:['cancelled','disqualified']}},transactionOptions());
    const contact=existing??await create('contacts',name,{email,source:'forma'});
    const lead=await create('leads',name,{contactId:contact.id,source:'forma'});
    result={contactId:contact.id,leadId:lead.id,responseId:response.id};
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
  }else{
   const opportunity=await repos.business.get(actor,'opportunities',String(input.opportunityId));
   if(opportunity.state!=='won'||typeof opportunity.data.leadId!=='string')throw new HttpError(409,'won_opportunity_required');
   const lead=await repos.business.get(actor,'leads',opportunity.data.leadId);
   const contact=await repos.business.get(actor,'contacts',String(lead.data.contactId));
   const existing=await repos.business.rows.findOne({tenantId:actor.tenantId,resource:'customers','data.email':{$eq:String(contact.data.email)},state:{$ne:'cancelled'}},transactionOptions());
   const customer=existing??await create('customers',contact.name,{email:String(contact.data.email),...(typeof contact.data.company==='string'?{company:contact.data.company}:{})});
   result={customerId:customer.id,opportunityId:opportunity.id};
  }
  const id=randomUUID();await this.receipts.insertOne({tenantId:actor.tenantId,id,kind,source,input,result,createdAt:new Date()},transactionOptions());return {id,...result,replayed:false};
 }
}
