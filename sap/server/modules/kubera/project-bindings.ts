import {createHash} from 'node:crypto';
import type {Collection,Db} from 'mongodb';
import type {Environment} from '../../../shared/contracts.ts';
import type {Principal} from '../../../shared/identity.ts';
import {eventScope,jsonObject,validName} from '../../../shared/validation.ts';
import type {Repositories} from '../../db/contracts.ts';
import {transactionOptions} from '../../db/transaction.ts';
import {HttpError} from '../../app/errors.ts';
type Binding={tenantId:string;productId:string;projectId:string;environment:Environment;gatewayProjectId:string;serviceId:string;providerId:string;templateKey:string;configName:string;active:boolean;revision:number;updatedBy:string};
type Outbox={tenantId:string;id:string;topic:string;payload:{orderId:string;paymentId?:string};createdAt:string};
type Receipt={tenantId:string;id:string;bindingRevision:number;eventId:string;notificationId:string;mode:'mock';createdAt:number};
const clean=<T extends {tenantId:string}>(r:T)=>{const {tenantId:_t,...v}=r;return v;};
export class CommerceProjectBindings{
 readonly rows:Collection<Binding>;readonly receipts:Collection<Receipt>;
 constructor(db:Db){this.rows=db.collection<Binding>('sap_kubera_project_bindings');this.receipts=db.collection<Receipt>('sap_kubera_project_receipts');}
 async initialize(){await Promise.all([this.rows.createIndex({tenantId:1,productId:1},{unique:true}),this.receipts.createIndex({tenantId:1,id:1},{unique:true})]);}
 async list(tenantId:string){return {bindings:(await this.rows.find({tenantId},transactionOptions()).limit(200).toArray()).map(clean),receipts:(await this.receipts.find({tenantId},transactionOptions()).sort({createdAt:-1}).limit(200).toArray()).map(clean),mode:'mock'};}
 async validate(row:Binding,repos:Repositories){
 const {tenantId,projectId,environment}=row;if(!(await repos.identity.tenantStatus(tenantId)).active)throw new HttpError(409,'tenant_inactive');
 const project=await repos.podiumCatalog.requireProject(tenantId,projectId);if(!project.environments.includes(environment))throw new HttpError(404,'environment_not_found');
 const gateway=await repos.harborProjects.require(tenantId,row.gatewayProjectId);if(gateway.status!=='active')throw new HttpError(409,'gateway_project_inactive');
 const config=await repos.configs.latest(tenantId,row.configName,environment,projectId);if(config?.data.enabled!==true)throw new HttpError(409,'commerce_integration_disabled');
 const [service,provider]=await Promise.all([repos.notificationDelivery.services.findOne({tenantId,id:{$eq:row.serviceId},active:true},transactionOptions()),repos.notificationDelivery.providers.findOne({tenantId,serviceId:row.serviceId,id:{$eq:row.providerId},channel:'email',kind:'mock',active:true},transactionOptions())]);if(!service||!provider)throw new HttpError(409,'notification_provider_unavailable');
 await repos.pigeonTemplates.previewService(tenantId,row.serviceId,row.templateKey,'email',{orderId:'fixture',paymentId:'fixture',amountMinor:0,currency:'INR'},!service.scopedTemplatesOnly);
 }
 async save(actor:Principal,raw:unknown,repos:Repositories){
 if(!['owner','admin'].includes(actor.role)||!transactionOptions().session)throw new HttpError(403,'forbidden');
 const scope=eventScope(raw);if(!scope||!jsonObject(raw)||!validName(raw.productId)||!validName(raw.gatewayProjectId)||!validName(raw.serviceId)||!validName(raw.providerId)||!validName(raw.templateKey)||!validName(raw.configName)||typeof raw.active!=='boolean'||typeof raw.expectedRevision!=='number'||!Number.isSafeInteger(raw.expectedRevision)||raw.expectedRevision<0)throw new HttpError(400,'invalid_commerce_binding');
 const tenantId=actor.tenantId,filter={tenantId,productId:{$eq:raw.productId}};await repos.commerce.fence(tenantId);const old=await this.rows.findOne(filter,transactionOptions());if((old?.revision??0)!==raw.expectedRevision)throw new HttpError(409,'binding_revision_conflict');
 if(!old&&await this.rows.countDocuments({tenantId},transactionOptions())>=200)throw new HttpError(409,'binding_limit');
 if(!await repos.kuberaOrders.products.findOne({tenantId,id:{$eq:raw.productId},active:true},transactionOptions()))throw new HttpError(404,'product_not_found');
 const row:Binding={tenantId,productId:raw.productId,...scope,gatewayProjectId:raw.gatewayProjectId,serviceId:raw.serviceId,providerId:raw.providerId,templateKey:raw.templateKey,configName:raw.configName,active:raw.active,revision:raw.expectedRevision+1,updatedBy:actor.userId};if(row.active)await this.validate(row,repos);
 if(old){if(!(await this.rows.replaceOne({...filter,revision:old.revision},row,transactionOptions())).modifiedCount)throw new HttpError(409,'binding_revision_conflict');}else await this.rows.insertOne(row,transactionOptions());return clean(row);
 }
 async dispatch(event:Outbox,repos:Repositories){
 if(!transactionOptions().session)throw Error('Cross-product dispatch requires transaction');
 if(event.topic!=='payment.succeeded')return null;const tenantId=event.tenantId,old=await this.receipts.findOne({tenantId,id:{$eq:event.id}},transactionOptions());if(old)return clean(old);
 const order=await repos.kuberaOrders.orders.findOne({tenantId,id:{$eq:event.payload.orderId},status:'paid'},transactionOptions());if(!order||!event.payload.paymentId)throw new HttpError(409,'commerce_dispatch_order_unavailable');
 const binding=await this.rows.findOne({tenantId,productId:order.productId,active:true},transactionOptions());if(!binding)return null;
 await this.validate(binding,repos);const payment=await repos.commerce.payments.findOne({tenantId,id:{$eq:event.payload.paymentId},orderId:order.id},transactionOptions());if(!payment||payment.amountMinor!==order.amountMinor||payment.currency!==order.currency)throw new HttpError(409,'commerce_dispatch_payment_unavailable');
 // No email address in analytics; deterministic tenant-scoped pseudonymous order identity.
 const eventId='kubera-'+event.id,distinctId=createHash('sha256').update(JSON.stringify([tenantId,order.id])).digest('hex');
 await repos.events.record(tenantId,{projectId:binding.projectId,environment:binding.environment,eventId,event:'purchase',distinctId,properties:{orderId:order.id,amountMinor:order.amountMinor,currency:order.currency},receivedAt:new Date().toISOString()});
 const notification=await repos.notificationDelivery.enqueue(tenantId,binding.serviceId,{providerId:binding.providerId,templateKey:binding.templateKey,channel:'email',recipient:order.customerEmail,variables:{orderId:order.id,paymentId:payment.id,amountMinor:payment.amountMinor,currency:payment.currency},idempotencyKey:eventId},repos);
 const receipt:Receipt={tenantId,id:event.id,bindingRevision:binding.revision,eventId,notificationId:notification.id,mode:'mock',createdAt:Date.now()};await this.receipts.insertOne(receipt,transactionOptions());return clean(receipt);
 }
}
