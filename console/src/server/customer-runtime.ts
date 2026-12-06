import { createHash, randomBytes } from 'node:crypto';
import { quotePlanChange, transactionalHttpOperation, tenantIsActive, type ActorContext, type SaplingSDK, type Store } from '@saplings/sdk';
import { writeInvitation } from '@saplings/kingsman';
import type { CustomerSession } from '../contracts.js';
import { InputError } from './input.js';

type Row = Record<string, unknown> & {id: string};
export type CustomerRuntimeBinding = {sdk: SaplingSDK; context: ActorContext};
/** Host must resolve an authoritative application identity and current permissions for each request.
 * Never construct permissions from a caller's body, or from an operator credential. */
export type CustomerRuntimeResolver = (session: CustomerSession, token: string) => Promise<CustomerRuntimeBinding | undefined>;
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const field = (value: unknown, label: string, max = 200) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new InputError('Invalid ' + label);
  return value.trim();
};
const shape = (input: Record<string, unknown>, keys: string[]) => {
  if (Object.keys(input).length !== keys.length || keys.some(key => !Object.hasOwn(input,key))) throw new InputError('Invalid operation fields.');
};
const revision = (value: unknown) => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new InputError('Invalid revision.');
  return value;
};
const pick = (row: Row, fields: string[]) => Object.fromEntries(fields.map(key => {
  const v = row[key];
  return [key, typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : null];
}));
const views = {
  members: {collection:'memberships', permission:'memberships:read', fields:['id','userId','role','status','revision']},
  subscriptions: {collection:'subscriptions', permission:'customer:billing:read', fields:['id','planId','status','trialEndsAt','updatedAt']},
  invoices: {collection:'invoices', permission:'customer:billing:read', fields:['id','status','totalMinor','currency','createdAt']},
  integrations: {collection:'integration-settings', permission:'integration-settings:read', fields:['id','name','provider','enabled','revision']},
} as const;
type View = keyof typeof views;
const isView = (value: string): value is View => Object.hasOwn(views,value);

export class CustomerRuntime {
  constructor(private sdk: SaplingSDK, private ctx: ActorContext) {}
  private async require(permission: string, row?: Row, tx?: Store) {
    if (this.ctx.impersonatorId) throw new InputError('Impersonation is not allowed.',403);
    await this.sdk.access.require(this.ctx, 'customer:admin', undefined, tx);
    await this.sdk.access.require(this.ctx, permission, row, tx);
    if (!(await tenantIsActive(tx ?? this.sdk.store, this.ctx.tenantId))) throw new InputError('Tenant is not active.',403);
  }
  private async get(collection: string, id: unknown, tx = this.sdk.store) {
    const row = await tx.get<Row>(this.ctx.tenantId, collection, field(id,'record ID'));
    if (!row) throw new InputError('Record not found.',404);
    return row;
  }
  private own(row: Row) {
    if (row.customerId !== this.ctx.actorId) throw new InputError('Record not found.',404);
    return row;
  }
  async list(view: string, cursor?: string) {
    if (!isView(view)) throw new InputError('Unknown customer view.',404);
    const v = views[view], store = this.sdk.store;
    await this.require(v.permission);
    if (!store.page) throw new InputError('Paged runtime store required.',503);
    const scope = [this.ctx.tenantId,this.ctx.actorId,view];
    let after: string | undefined;
    if (cursor) {
      const c = await store.get<{id:string;scope:string;after:string;expires:number}>(this.ctx.tenantId,'customer-runtime-cursors',field(cursor,'cursor',64));
      if (!c || c.scope !== hash(scope) || c.expires <= Date.now()) throw new InputError('Invalid customer cursor.');
      after = c.after;
    }
    const page = await store.page<Row>(this.ctx.tenantId,v.collection,50,after);
    if (page.items.length > 50 || (page.next && after && page.next <= after)) throw new InputError('Invalid runtime page.',502);
    const items = [];
    for (const row of page.items) {
      if ((view === 'subscriptions' || view === 'invoices') && row.customerId !== this.ctx.actorId) continue;
      if (!(await this.sdk.access.has(this.ctx,v.permission,row))) continue;
      let visible = row;
      if (view === 'integrations') {
        if (this.sdk.domains.hasPolicy(v.collection)) {
          try { visible = await this.sdk.domains.authorizeRecord(this.ctx,v.collection,'read',row) as Row; }
          catch (error) {
            if (error instanceof Error && 'statusCode' in error && error.statusCode === 403) continue;
            throw error;
          }
        } else if (this.sdk.config.app.environment === 'production') throw new InputError('Explicit integration policy required.',403);
      }
      const item = pick({...visible, ...(view==='members' && {revision:visible.revision??0})},[...v.fields]);
      if (view === 'subscriptions' && typeof row.planId === 'string') {
        const plan = await store.get<Row>(this.ctx.tenantId,'plans',row.planId);
        if (plan) Object.assign(item,{plan:pick(plan,['id','name','priceMinor','currency'])});
      }
      items.push(item);
    }
    let nextCursor: string | undefined;
    if (page.next) {
      nextCursor = randomBytes(24).toString('base64url');
      await store.put(this.ctx.tenantId,'customer-runtime-cursors',{id:nextCursor,scope:hash(scope),after:page.next,expires:Date.now()+900000});
    }
    return {items,nextCursor};
  }
  private async quote(input: Record<string,unknown>, tx = this.sdk.store, effectiveAt = Date.now()) {
    await this.require('customer:billing:change',undefined,tx);
    const sub = this.own(await this.get('subscriptions',input.subscriptionId,tx));
    if (sub.status !== 'active') throw new InputError('Active subscription required.',409);
    await this.require('customer:billing:change',sub,tx);
    const schedule = this.own(await this.get('billing-schedules',sub.id,tx));
    const plan = await this.get('plans',input.planId,tx);
    if (plan.id === sub.planId || (plan.availability ?? 'active') !== 'active' || schedule.status !== 'active' ||
        plan.currency !== schedule.currency) throw new InputError('Plan change unavailable.',409);
    const end = Number(schedule.nextDueAt), interval = Number(schedule.intervalDays);
    if (!Number.isSafeInteger(end) || !Number.isSafeInteger(interval) || interval < 1 || interval > 366)
      throw new InputError('Billing period unavailable.',409);
    const start = end - interval * 86400000;
    const quote = quotePlanChange({oldMinor:Number(schedule.amountMinor),newMinor:Number(plan.priceMinor),periodStart:start,periodEnd:end,effectiveAt});
    return {subscriptionId:sub.id,planId:plan.id,currency:String(plan.currency),effectiveAt,...quote,
      fingerprint:hash([sub,schedule,plan,effectiveAt])};
  }
  async action(action: string, input: Record<string,unknown>, key: string) {
    const {sdk,ctx} = this;
    if (action === 'quote') { shape(input,['subscriptionId','planId']); return this.quote(input); }
    if (action === 'invoice-download') {
      shape(input,['id']); await this.require('customer:billing:read');
      const invoice = this.own(await this.get('invoices',input.id));
      await this.require('customer:billing:read',invoice);
      const fileKey = field(invoice.fileKey,'invoice file key',1024), version = field(invoice.fileVersion,'invoice file version',512);
      const file = await sdk.storage.download(ctx,fileKey,version);
      if (!file || file.version !== version || Buffer.from(file.data.subarray(0,5)).toString('ascii') !== '%PDF-') throw new InputError('Invoice file not found.',404);
      if (file.data.byteLength > 1024*1024) throw new InputError('Invoice file exceeds download limit.',413);
      await sdk.audit.record(ctx,'customer.invoice.downloaded','invoices',invoice.id);
      return {filename:'invoice-'+invoice.id.replace(/[^a-zA-Z0-9_-]/g,'_')+'.pdf',base64:Buffer.from(file.data).toString('base64')};
    }
    const permissions: Record<string,string> = {'invite':'memberships:write','revoke':'memberships:write',
      'subscription-change':'customer:billing:change','integration-update':'integration-settings:update'};
    if (!Object.hasOwn(permissions,action)) throw new InputError('Unknown customer action.',404);
    const permission = permissions[action];
    // Canonical invitation issuance uses the SDK role-grant checks and its own transaction.
    // Do not store the invitation secret in an idempotency response or audit.
    if (action === 'invite') {
      shape(input,['email','role']); await this.require(permission);
      const email = field(input.email,'email',254).toLowerCase();
      const role = field(input.role,'role',100);
      if (role !== 'member') throw new InputError('Only member invitations are supported.',403);
      await sdk.access.requireRoleGrant(ctx,[role]);
      const secret = randomBytes(32).toString('base64url');
      // Canonical Kingsman invitation, with idempotency fence; secret is returned once.
      const result = await transactionalHttpOperation(sdk.store,ctx,{operation:'customer.invite',key,method:'POST',input:{email,role}},async tx=>{
        const id = await writeInvitation(tx,ctx,email,[role],secret,Date.now()+86400000);
        await sdk.audit.record(ctx,'customer.invited','invitations',id,undefined,tx);
        return {status:201,body:{id,expiresIn:86400}};
      },tx=>this.require(permission,undefined,tx));
      return {...result.body as object, ...(result.replayed ? {replayed:true} : {secret})};
    }
    const result = await transactionalHttpOperation(sdk.store,ctx,{operation:'customer.'+action,key,method:'POST',input},async tx=>{
      if (action === 'revoke') {
        shape(input,['id','revision']);
        const row = await this.get('memberships',input.id,tx);
        await this.require(permission,row,tx);
        if (row.userId === ctx.actorId || row.role !== 'member' || row.status !== 'active') throw new InputError('Membership cannot be revoked.',403);
        if (revision(input.revision) !== revision(row.revision ?? 0)) throw new InputError('Membership changed.',409);
        const next = {...row,status:'revoked',revision:revision(row.revision ?? 0)+1,updatedAt:new Date().toISOString()};
        await tx.put(ctx.tenantId,'memberships',next);
        await sdk.audit.record(ctx,'customer.membership.revoked','memberships',row.id,undefined,tx);
        return {status:200,body:pick(next,['id','status','revision'])};
      }
      if (action === 'subscription-change') {
        shape(input,['subscriptionId','planId','effectiveAt','fingerprint']);
        const at = revision(input.effectiveAt);
        if (at > Date.now() || Date.now()-at > 300000) throw new InputError('Quote expired.',409);
        const quote = await this.quote(input,tx,at);
        if (quote.fingerprint !== input.fingerprint) throw new InputError('Quote changed.',409);
        const id = hash([ctx.actorId,key]);
        await tx.put(ctx.tenantId,'customer-subscription-change-requests',{id,customerId:ctx.actorId,...quote,status:'pending_review'});
        await sdk.audit.record(ctx,'customer.subscription.change.requested','subscriptions',quote.subscriptionId,{requestId:id},tx);
        return {status:201,body:{id,status:'pending_review',quote}};
      }
      shape(input,['id','revision','enabled']);
      if (typeof input.enabled !== 'boolean') throw new InputError('Invalid enabled flag.');
      const row = await this.get('integration-settings',input.id,tx);
      await this.require(permission,row,tx);
      if (revision(input.revision) !== revision(row.revision ?? 0)) throw new InputError('Integration changed.',409);
      const next = {...row,enabled:input.enabled,revision:revision(row.revision ?? 0)+1,updatedAt:new Date().toISOString()};
      if (sdk.domains.hasPolicy('integration-settings')) await sdk.domains.mutate(ctx,'integration-settings',row.id,'update',{enabled:input.enabled},tx,{expected:revision(input.revision)});
      else {
        if (sdk.config.app.environment === 'production') throw new InputError('Explicit integration policy required.',403);
        await tx.put(ctx.tenantId,'integration-settings',next);
      }
      await sdk.audit.record(ctx,'customer.integration.updated','integration-settings',row.id,undefined,tx);
      return {status:200,body:pick(next,['id','enabled','revision'])};
    },tx=>this.require(permission,undefined,tx));
    return result.body;
  }
}
