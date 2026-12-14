import {BusinessEvents} from './business-events.ts';
import {BusinessEntitlements} from './entitlements.ts';
import {SpecialtyRepository} from './specialty.ts';
import { randomUUID } from 'node:crypto';
import type { Collection, Db, Filter } from 'mongodb';
import {canWorkspace} from '../../../shared/workspace-access.ts';
import type { Principal } from '../../../shared/identity.ts';
import type { JsonObject } from '../../../shared/contracts.ts';
import { businessCatalog, canBusiness, ownsBusinessRecord, isBusinessAdmin, initialBusinessState, businessTransitions, businessEditable, referenceFields } from '../../../shared/business.ts';
import type { BusinessRecord, BusinessResource } from '../../../shared/business.ts';
import { transactionOptions } from '../../db/transaction.ts';
import { guardBusiness } from './business-guards.ts';
import { HttpError } from '../../app/errors.ts';
import {supportMetadata,ensureSla,updateTicketSla,slaSettings} from './support-sla.ts';
import type {SupportMeta,SlaSettings} from './support-sla.ts';

export interface SupportQueue {tenantId:string;id:string;name:string;memberIds:string[];revision:number}
export interface SupportRoute {tenantId:string;priority:string;queueId:string}
interface Stored extends BusinessRecord { tenantId: string; supportQueueId?:string|null; supportQueueMembers?:string[]; converted?: { requestId: string; opportunityId: string; amountMinor: number; currency: string; name: string }; measurementTotal?: number; handoffAt?: string; handoffBy?:string }
interface Measurement { id: string; tenantId: string; campaignId: string; requestId: string; kind: string; costMinor: number; at: string }
const present = ({ id, resource, name, ownerId, state, data, revision, updatedAt }: Stored): BusinessRecord =>
  ({ id, resource, name, ownerId, state, data, revision, updatedAt });
export class BusinessRepository {
  readonly entitlements:BusinessEntitlements;
  readonly events:BusinessEvents;
  readonly specialty:SpecialtyRepository;
  readonly supportMeta:Collection<SupportMeta>;
  readonly slaSettings:Collection<SlaSettings>;
  readonly supportQueues:Collection<SupportQueue>;
  readonly supportRoutes:Collection<SupportRoute>;
  readonly fences: Collection<{tenantId:string;version:number}>;
  readonly rows: Collection<Stored>;
  readonly measurements: Collection<Measurement>;
  readonly workspaceContent:Collection<{tenantId:string;id:string;feature:string;state:string}>;
  constructor(db: Db) { this.workspaceContent=db.collection('sap_siza_records');this.events=new BusinessEvents(db);this.entitlements=new BusinessEntitlements(db);this.specialty=new SpecialtyRepository(db,this.entitlements);this.supportMeta=supportMetadata(db);this.slaSettings=slaSettings(db); this.supportQueues=db.collection<SupportQueue>('sap_support_queues');this.supportRoutes=db.collection<SupportRoute>('sap_support_routes'); this.fences=db.collection('sap_business_fences'); this.rows = db.collection<Stored>('sap_business_records'); this.measurements = db.collection<Measurement>('sap_business_measurements'); }
  async initialize() {
    await Promise.all([
      this.entitlements.initialize(),
      this.events.initialize(),
      this.specialty.initialize(),
      this.fences.createIndex({tenantId:1},{unique:true}),
      this.slaSettings.createIndex({tenantId:1},{unique:true}),
      this.supportQueues.createIndex({tenantId:1,id:1},{unique:true}),
      this.supportQueues.createIndex({tenantId:1,name:1},{unique:true}),
      this.supportRoutes.createIndex({tenantId:1,priority:1},{unique:true}),
      this.rows.createIndex({tenantId:1,resource:1,supportQueueId:1}),
      this.rows.createIndex({tenantId:1,resource:1,supportQueueMembers:1}),
      this.rows.createIndex({ tenantId: 1, resource: 1, id: 1 }, { unique: true }),
      this.rows.createIndex({ tenantId: 1, resource: 1, updatedAt: -1, id: 1 }),
      this.rows.createIndex({ tenantId: 1, resource: 1, ownerId: 1 }),
      this.measurements.createIndex({ tenantId: 1, requestId: 1 }, { unique: true }),
      this.measurements.createIndex({ tenantId: 1, campaignId: 1, at: -1 }),
    ]);
  }
  authorize(actor: Principal, resource: BusinessResource, action: 'read' | 'write') {
    if (!canBusiness(actor, resource, action)) throw new HttpError(403, 'forbidden');
  }
  filter(actor: Principal, resource: BusinessResource, action: 'read' | 'write'): Filter<Stored> {
    this.authorize(actor, resource, action);
    return { tenantId: actor.tenantId, resource, ...(ownsBusinessRecord(actor, resource, '', action) ? {} : resource==='tickets'?{$or:[{ownerId:actor.userId},{supportQueueMembers:actor.userId}]}:{ ownerId: actor.userId }) };
  }
  async employeeDirectory(actor:Principal){
    await this.entitlements.require(actor.tenantId,'PeopleOS');
    if(!isBusinessAdmin(actor)&&!['read','write'].includes(actor.businessGrants?.PeopleOS??''))throw new HttpError(403,'forbidden');
    const rows=await this.rows.find({tenantId:actor.tenantId,resource:'employees',state:'active'},transactionOptions()).sort({name:1,id:1}).limit(100).toArray();
    return rows.map(row=>({id:row.id,name:row.name,state:row.state,department:row.data.department,jobTitle:row.data.jobTitle,managerId:row.data.managerId,startDate:row.data.startDate}));
  }
  async catalog(actor: Principal) {
    const plan=await this.entitlements.current.findOne({tenantId:actor.tenantId},transactionOptions());
    return Object.entries(businessCatalog).filter(([,v])=>!plan||plan.capabilities.includes(v.capability)).filter(([key]) => canBusiness(actor, key as BusinessResource, 'read'))
      .map(([id, definition]) => ({ id, ...definition, writable: canBusiness(actor, id as BusinessResource, 'write') }));
  }
  async list(actor: Principal, resource: BusinessResource, query = '', max = 100) {
    await this.entitlements.require(actor.tenantId,businessCatalog[resource].capability);
    const filter = this.filter(actor, resource, 'read');
    if (query) filter.name = { $regex: query.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    return (await this.rows.find(filter, transactionOptions()).sort({ updatedAt: -1, id: 1 }).limit(max).toArray()).map(present);
  }
  async get(actor: Principal, resource: BusinessResource, id: string, action: 'read' | 'write' = 'read') {
    await this.entitlements.require(actor.tenantId,businessCatalog[resource].capability);
    const row = await this.rows.findOne({ ...this.filter(actor, resource, action), id }, transactionOptions());
    if (!row) throw new HttpError(404, 'record_not_found');
    return row;
  }
  async verifyReferences(actor: Principal, data: JsonObject) {
    for (const [key, value] of Object.entries(data)) {
      const resource = referenceFields[key];
      if (!resource || typeof value !== 'string') continue;
      if(key==='contentId'){
        const content=await this.workspaceContent.findOne({tenantId:actor.tenantId,id:{$eq:value},feature:{$in:['cms','content-studio']}},transactionOptions());
        if(content){await this.entitlements.require(actor.tenantId,'CMS');if(!canWorkspace(actor,'CMS','read'))throw new HttpError(403,'reference_forbidden');if(content.state==='archived')throw new HttpError(400,'invalid_reference');continue;}
      }
      await this.entitlements.require(actor.tenantId,businessCatalog[resource].capability);
      if (!canBusiness(actor, resource, 'read')) throw new HttpError(403, 'reference_forbidden');
      const ref = await this.rows.findOne({ ...this.filter(actor, resource, 'read'), id: value }, transactionOptions());
      if (!ref || ['cancelled','disqualified','lost'].includes(ref.state)) throw new HttpError(400, 'invalid_reference');
      if (key === 'debitAccountId' || key === 'creditAccountId') {
        if (ref.data.currency !== data.currency) throw new HttpError(400, 'currency_mismatch');
      }
    }
  }
  async fence(tenantId:string){
    if(!transactionOptions().session)throw new Error('Business mutations require a transaction');
    await this.fences.updateOne({tenantId:{$eq:tenantId}},{$inc:{version:1},$setOnInsert:{tenantId}},{...transactionOptions(),upsert:true});
  }
  async assertPayment(actor:Principal,id:string|null,data:JsonObject,state:string){
    if(!['active','completed'].includes(state))return;
    const invoice=await this.get(actor,'invoices',String(data.invoiceId));
    if(invoice.state!=='active'||invoice.data.currency!==data.currency||typeof data.amountMinor!=='number'||data.amountMinor<=0)throw new HttpError(409,'invoice_payment_conflict');
    const rows=await this.rows.find({tenantId:actor.tenantId,resource:'payments','data.invoiceId':invoice.id,state:{$in:['active','completed']},...(id?{id:{$ne:id}}:{})},transactionOptions()).limit(1001).toArray();if(rows.length>1000)throw new HttpError(409,'payment_limit');
    if(rows.some(x=>x.data.currency!==invoice.data.currency||x.data.reference===data.reference))throw new HttpError(409,'payment_reference_conflict');
    if(rows.reduce((sum,x)=>sum+Number(x.data.amountMinor),0)+data.amountMinor>Number(invoice.data.amountMinor))throw new HttpError(409,'invoice_overpayment');
  }
  async invoiceBalance(actor:Principal,id:string){const invoice=await this.get(actor,'invoices',id);await this.entitlements.require(actor.tenantId,businessCatalog.payments.capability);this.authorize(actor,'payments','read');const rows=await this.rows.find({tenantId:actor.tenantId,resource:'payments','data.invoiceId':id,state:'completed'},transactionOptions()).limit(1001).toArray();if(rows.length>1000||rows.some(x=>x.data.currency!==invoice.data.currency))throw new HttpError(409,'payment_reconciliation_conflict');const paidMinor=rows.reduce((sum,x)=>sum+Number(x.data.amountMinor),0);return {invoiceId:id,currency:invoice.data.currency,totalMinor:invoice.data.amountMinor,paidMinor,balanceMinor:Number(invoice.data.amountMinor)-paidMinor,mode:'local-bookkeeping'};}
  async settleInvoice(actor:Principal,id:string,revision:number){
    if(!isBusinessAdmin(actor))throw new HttpError(403,'forbidden');await this.fence(actor.tenantId);const invoice=await this.get(actor,'invoices',id,'write');if(invoice.revision!==revision||invoice.state!=='active')throw new HttpError(409,'revision_conflict');const balance=await this.invoiceBalance(actor,id);if(balance.balanceMinor!==0)throw new HttpError(409,'invoice_balance_outstanding');return this.change(actor,'invoices',id,revision,undefined,'completed');
  }
  async create(actor: Principal, resource: BusinessResource, input: { name: string; data: JsonObject }) {
    await this.entitlements.require(actor.tenantId,businessCatalog[resource].capability);
    this.authorize(actor, resource, 'write');
    await this.fence(actor.tenantId);
    await this.verifyReferences(actor, input.data);
    const row: Stored = { ...input, tenantId: actor.tenantId, resource, id: randomUUID(), ownerId: actor.userId, state: initialBusinessState(resource), revision: 1, updatedAt: new Date().toISOString() };
    if(resource==='tickets'){
      const route=await this.supportRoutes.findOne({tenantId:actor.tenantId,priority:String(input.data.priority)},transactionOptions());
      const queue=route?await this.supportQueues.findOne({tenantId:actor.tenantId,id:route.queueId},transactionOptions()):null;
      if(queue){row.supportQueueId=queue.id;row.supportQueueMembers=queue.memberIds;}
    }
    await guardBusiness(this.rows,actor.tenantId,resource,null,input.data,row.state);
    await this.rows.insertOne(row, transactionOptions());
    if(resource==='tickets')await ensureSla(this.supportMeta,actor.tenantId,row,await this.slaSettings.findOne({tenantId:actor.tenantId},transactionOptions()));
    await this.events.append(actor,resource,row.id,row.revision,'business.create');
    return present(row);
  }
  async change(actor: Principal, resource: BusinessResource, id: string, revision: number, input?: { name: string; data: JsonObject }, state?: string) {
    await this.fence(actor.tenantId);
    const row = await this.get(actor, resource, id, 'write');
    if (row.revision !== revision) throw new HttpError(409, 'revision_conflict');
    if (input && !businessEditable(resource, row.state)) throw new HttpError(409, 'record_not_editable');
    if (state && !businessTransitions(resource, row.state, isBusinessAdmin(actor)).includes(state)) throw new HttpError(409, 'invalid_transition');
    if (resource === 'campaigns' && state === 'running' && (!row.data.budgetMinor || typeof row.data.endAt !== 'string' || Date.parse(row.data.endAt) <= Date.now())) throw new HttpError(409, 'invalid_campaign');
    if (input) await this.verifyReferences(actor, input.data);
    if(resource==='payments')await this.assertPayment(actor,id,input?.data??row.data,state??row.state);
    if(resource==='invoices'&&(input||state==='completed'||state==='cancelled')){
      const related=await this.rows.countDocuments({tenantId:actor.tenantId,resource:'payments','data.invoiceId':id,state:{$in:['active','completed']}},transactionOptions());
      if(related&&(input||state==='cancelled'))throw new HttpError(409,'invoice_has_payments');
      if(state==='completed'&&(await this.invoiceBalance(actor,id)).balanceMinor!==0)throw new HttpError(409,'invoice_balance_outstanding');
    }
    if(resource==='marketing_events'&&(state==='active'||state==='completed')){
      const contact=await this.get(actor,'contacts',String((input?.data??row.data).contactId));
      if(contact.data.consented!==true)throw new HttpError(409,'marketing_consent_required');
    }
    await guardBusiness(this.rows,actor.tenantId,resource,id,input?.data??row.data,state??row.state);
    const changed = await this.rows.findOneAndUpdate({ ...this.filter(actor, resource, 'write'), id: { $eq: String(id) }, revision: { $eq: Number(revision) } }, { $set: { ...(input ? { name: input.name, data: input.data } : {}), ...(state ? { state: String(state) } : {}), updatedAt: new Date().toISOString() }, $inc: { revision: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
    if (!changed) throw new HttpError(409, 'revision_conflict');
    if(resource==='tickets')await updateTicketSla(this.supportMeta,actor.tenantId,row,changed);
    await this.events.append(actor,resource,changed.id,changed.revision,'business.update');
    return present(changed);
  }
  async report(actor: Principal, resource: BusinessResource) {
    await this.entitlements.require(actor.tenantId,businessCatalog[resource].capability);
    return this.rows.aggregate<{ state: string; count: number }>([{ $match: this.filter(actor, resource, 'read') }, { $group: { _id: '$state', count: { $sum: 1 } } }, { $project: { _id: 0, state: '$_id', count: 1 } }, { $sort: { state: 1 } }], transactionOptions()).toArray();
  }
  async convertLead(actor: Principal, leadId: string, input: { requestId: string; name: string; amountMinor: number; currency: string }) {
    await this.fence(actor.tenantId);
    await this.entitlements.require(actor.tenantId,businessCatalog.opportunities.capability);this.authorize(actor, 'opportunities', 'write');
    const lead = await this.get(actor, 'leads', leadId, 'write');
    if (lead.converted) {
      if (lead.converted.requestId !== input.requestId || lead.converted.amountMinor !== input.amountMinor || lead.converted.currency !== input.currency || lead.converted.name !== input.name) throw new HttpError(409, 'already_converted');
      return { id: lead.converted.opportunityId, replayed: true };
    }
    if (lead.state !== 'qualified') throw new HttpError(409, 'qualification_required');
    const op: Stored = { tenantId: actor.tenantId, id: randomUUID(), ownerId: lead.ownerId, resource: 'opportunities', name: input.name, data: { leadId, amountMinor: input.amountMinor, currency: input.currency, probability: 20 }, state: 'qualification', revision: 1, updatedAt: new Date().toISOString() };
    const changed = await this.rows.updateOne({ ...this.filter(actor, 'leads', 'write'), id: leadId, revision: lead.revision, state: 'qualified' }, { $set: { state: 'converted', converted: { ...input, opportunityId: op.id }, updatedAt: op.updatedAt }, $inc: { revision: 1 } }, transactionOptions());
    if (!changed.modifiedCount) throw new HttpError(409, 'conversion_conflict');
    await this.rows.insertOne(op, transactionOptions());
    await this.events.append(actor,'leads',lead.id,lead.revision+1,'business.update');await this.events.append(actor,'opportunities',op.id,1,'business.create');
    return { id: op.id, replayed: false };
  }
  async handoff(actor:Principal,id:string){
    if(!isBusinessAdmin(actor))throw new HttpError(403,'commercial_approval_required');
    await this.fence(actor.tenantId);
    const proposal=await this.get(actor,'proposals',id,'write');
    const opportunity=await this.get(actor,'opportunities',String(proposal.data.opportunityId),'write');
    if(proposal.state==='completed'&&proposal.handoffAt)return {id,opportunityId:opportunity.id,replayed:true};
    if(proposal.state!=='approved')throw new HttpError(409,'approved_proposal_required');
    if(opportunity.state!=='negotiation')throw new HttpError(409,'negotiation_required');
    if(opportunity.data.currency!==proposal.data.currency||opportunity.data.amountMinor!==proposal.data.amountMinor)throw new HttpError(409,'commercial_terms_mismatch');
    const now=new Date().toISOString();
    await this.rows.updateOne({tenantId:actor.tenantId,resource:'proposals',id:{$eq:id},revision:proposal.revision},{$set:{state:'completed',handoffAt:now,handoffBy:actor.userId,updatedAt:now},$inc:{revision:1}},transactionOptions());
    await this.rows.updateOne({tenantId:actor.tenantId,resource:'opportunities',id:opportunity.id,revision:opportunity.revision},{$set:{state:'won',updatedAt:now},$inc:{revision:1}},transactionOptions());
    await this.events.append(actor,'proposals',id,proposal.revision+1,'business.update');await this.events.append(actor,'opportunities',opportunity.id,opportunity.revision+1,'business.update');
    return {id,opportunityId:opportunity.id,replayed:false};
  }
  async coverage(actor:Principal,start:number,end:number){
    await this.entitlements.require(actor.tenantId,businessCatalog.coverage_requirements.capability);await this.entitlements.require(actor.tenantId,businessCatalog.workforce_shifts.capability);
    const requirements=await this.rows.find({...this.filter(actor,'coverage_requirements','read'),state:'active'}).limit(1001).toArray();
    const shifts=await this.rows.find({...this.filter(actor,'workforce_shifts','read'),state:{$in:['approved','completed']}}).limit(1001).toArray();
    if(requirements.length>1000||shifts.length>1000)throw new HttpError(409,'report_limit_exceeded');
    return requirements.filter(r=>Date.parse(String(r.data.startAt))>=start&&Date.parse(String(r.data.startAt))<end).map(r=>{
      const assignedCount=new Set(shifts.filter(s=>Date.parse(String(s.data.startAt))<=Date.parse(String(r.data.startAt))&&Date.parse(String(s.data.endAt))>=Date.parse(String(r.data.endAt))).map(s=>s.data.employeeId)).size;
      return {id:r.id,name:r.name,startAt:r.data.startAt,endAt:r.data.endAt,requiredCount:r.data.requiredCount,assignedCount,shortfall:Math.max(0,Number(r.data.requiredCount)-assignedCount),skillConstraintNotEvaluated:!!r.data.skill};
    });
  }
  async leaveSummary(actor:Principal,year:number){
    await this.entitlements.require(actor.tenantId,businessCatalog.leave_requests.capability);
    const rows=await this.rows.find({...this.filter(actor,'leave_requests','read'),state:{$in:['approved','completed']}}).limit(1001).toArray();
    if(rows.length>1000)throw new HttpError(409,'report_limit_exceeded');
    const totals=new Map<string,{employeeId:string;leaveType:string;usedDays:number}>();
    for(const row of rows){if(!String(row.data.startDate).startsWith(String(year))||!String(row.data.endDate).startsWith(String(year)))continue;const employeeId=String(row.data.employeeId),leaveType=String(row.data.leaveType),key=JSON.stringify([employeeId,leaveType]);const item=totals.get(key)??{employeeId,leaveType,usedDays:0};item.usedDays+=Math.round((Date.parse(String(row.data.endDate))-Date.parse(String(row.data.startDate)))/86400000)+1;totals.set(key,item);}
    return [...totals.values()];
  }
  async forecast(actor: Principal) {
    await this.entitlements.require(actor.tenantId,businessCatalog.opportunities.capability);
    const rows = await this.rows.find({ ...this.filter(actor, 'opportunities', 'read'), state: { $nin: ['won','lost'] } }, transactionOptions()).limit(1001).toArray();
    if (rows.length > 1000) throw new HttpError(409, 'report_limit_exceeded');
    const totals = new Map<string, { state: string; currency: string; count: number; amountMinor: number; weightedMinor: number }>();
    for (const row of rows) {
      const currency = String(row.data.currency), key = row.state + ':' + currency;
      const item = totals.get(key) ?? { state: row.state, currency, count: 0, amountMinor: 0, weightedMinor: 0 };
      item.count++; item.amountMinor += Number(row.data.amountMinor); item.weightedMinor += Math.round(Number(row.data.amountMinor) * Number(row.data.probability) / 100);
      if (!Number.isSafeInteger(item.amountMinor) || !Number.isSafeInteger(item.weightedMinor)) throw new HttpError(409, 'report_overflow');
      totals.set(key, item);
    }
    return [...totals.values()];
  }
  async measure(actor: Principal, campaignId: string, input: { requestId: string; kind: string; costMinor: number }) {
    const row = await this.get(actor, 'campaigns', campaignId, 'write');
    const previous = await this.measurements.findOne({ tenantId: actor.tenantId, requestId: { $eq: String(input.requestId) } }, transactionOptions());
    if (previous) {
      if (previous.campaignId !== campaignId || previous.kind !== input.kind || previous.costMinor !== input.costMinor) throw new HttpError(409, 'request_conflict');
      return { id: previous.id, replayed: true, mode: 'mock' };
    }
    const now = Date.now();
    if (row.state !== 'running' || now < Date.parse(String(row.data.startAt)) || now >= Date.parse(String(row.data.endAt))) throw new HttpError(409, 'campaign_not_running');
    const spent = row.measurementTotal ?? 0;
    if (spent + input.costMinor > Number(row.data.budgetMinor)) throw new HttpError(409, 'budget_exceeded');
    const result = await this.rows.updateOne({ ...this.filter(actor, 'campaigns', 'write'), id: campaignId, revision: row.revision, state: 'running' }, { $inc: { measurementTotal: input.costMinor, revision: 1 } }, transactionOptions());
    if (!result.matchedCount) throw new HttpError(409, 'revision_conflict');
    const entry = { ...input, tenantId: actor.tenantId, campaignId, id: randomUUID(), at: new Date().toISOString() };
    await this.measurements.insertOne(entry, transactionOptions());
    return { id: entry.id, replayed: false, mode: 'mock' };
  }
  async campaignReport(actor: Principal, id: string) {
    const campaign = await this.get(actor, 'campaigns', id);
    const rows = await this.measurements.aggregate([{ $match: { tenantId: actor.tenantId, campaignId: id } }, { $group: { _id: '$kind', count: { $sum: 1 }, costMinor: { $sum: '$costMinor' } } }, { $project: { _id: 0, kind: '$_id', count: 1, costMinor: 1 } }], transactionOptions()).toArray();
    return { mode: 'mock', currency: campaign.data.currency, rows };
  }
}
