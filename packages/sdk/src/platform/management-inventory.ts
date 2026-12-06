import { randomUUID } from 'node:crypto';
import type { SaplingSDK } from '../index.js';
import type { ActorContext, JsonRecord } from '../types.js';
import { atomic, fail, hash, integer, now, requireActiveTenant, text } from '../runtime/primitives.js';

/** Fixed metadata projections for trusted management hosts. Never accept a collection from a caller. */
const inventories = {
  'notification-templates': {
    collection: 'notification-templates',
    fields: ['id', 'name', 'createdAt', 'updatedAt', 'revision'],
    domain: true,
  },
  'notification-deliveries': {
    collection: 'notification-deliveries',
    fields: ['id', 'channel', 'status', 'createdAt', 'updatedAt'],
  },
  'webhook-receipts': {
    collection: 'webhook-inbox',
    fields: ['id', 'source', 'receivedAt'],
  },
  coupons: {
    collection: 'coupons',
    fields: ['id', 'discountBps', 'maxUses', 'uses', 'perCustomerLimit', 'expiresAt', 'availability'],
  },
  refunds: {
    collection: 'provider-refunds',
    fields: ['id', 'provider', 'amountMinor', 'status', 'reconciled'],
  },
  'security-findings': {
    collection: 'vulnerabilities',
    fields: ['id', 'title', 'severity', 'status', 'createdAt', 'updatedAt'],
    domain: true,
  },
  'integration-inventory': {
    collection: 'integration-settings',
    fields: ['id', 'name', 'provider', 'createdAt', 'updatedAt', 'revision'],
    domain: true,
  },
} as const;
export type ManagementInventory = keyof typeof inventories;

export function isManagementInventory(name: string): name is ManagementInventory {
  return Object.hasOwn(inventories, name);
}

function project(row: JsonRecord, fields: readonly string[]) {
  return Object.fromEntries(
    fields.map((key) => {
      const value = row[key];
      return [
        key,
        typeof value === 'string'
          ? value.slice(0, 512)
          : typeof value === 'boolean' || typeof value === 'number'
            ? value
            : null,
      ];
    }),
  );
}

export async function managementInventory(
  sdk: SaplingSDK,
  ctx: ActorContext,
  name: ManagementInventory,
  input: { after?: string; limit?: number } = {},
) {
  if (!isManagementInventory(name)) return fail('Unknown management inventory', 'NOT_FOUND', 404);
  await sdk.access.requireService(ctx, 'console:' + name + ':read');
  const view = inventories[name];
  const limit = integer(input.limit ?? 50, 'limit', 1, 100);
  const after = input.after === undefined ? undefined : text(input.after, 'cursor', 512);
  const policy = sdk.domains.hasPolicy(view.collection);
  if ('domain' in view && sdk.config.app.environment === 'production' && !policy)
    return fail('Explicit domain policy required', 'FORBIDDEN', 403);
  if (!sdk.store.page && !policy)
    return fail('Cursor pagination unavailable', 'CONFIG_REQUIRED', 503);
  const page = policy
    ? await sdk.domains.list(ctx, view.collection, { limit, after })
    : await sdk.store.page!<JsonRecord>(ctx.tenantId, view.collection, limit, after);
  return {
    columns: view.fields,
    items: page.items.map((row) => project(name==='coupons'?{...row,availability:row.availability??'active'}:name==='notification-templates'||name==='integration-inventory'?{...row,revision:row.revision??0}:row, view.fields)),
    next: page.next,
  };
}

/** Inventory without object contents, metadata or presigned links. */
export async function managementStorageInventory(
  sdk: SaplingSDK,
  ctx: ActorContext,
  after?: string,
  prefix = '',
) {
  await sdk.access.requireService(ctx, 'console:storage-inventory:read');
  const page = await sdk.storage.page(ctx, prefix, 50, after);
  return { columns: ['key', 'version', 'size'], ...page };
}

/** Explicit support management uses the canonical ticket capability and its requester/manager policy. */
export async function managementSupportTickets(sdk: SaplingSDK, ctx: ActorContext, after?: string) {
  await sdk.access.requireService(ctx, 'console:support-tickets:read');
  const result = (await sdk.invokeCapability(ctx, 'SAAS-178', 'list', {
    limit: 50,
    ...(after === undefined ? {} : { after: text(after, 'cursor', 512) }),
  })) as { items: JsonRecord[]; next?: string };
  const columns = ['id', 'subject', 'status', 'assigneeId', 'revision', 'createdAt', 'updatedAt'];
  return { columns, items: result.items.map((row) => project({...row, revision: row.revision ?? 0}, columns)), next: result.next };
}

/** Record remediation state, not proof that a vulnerability has been fixed. */
export async function managementFindingTransition(
  sdk: SaplingSDK,
  ctx: ActorContext,
  input: { id: string; expectedStatus: string; status: string },
) {
  await sdk.access.requireService(ctx, 'console:security-findings:write');
  const id = text(input.id, 'finding id', 200);
  const transitions: Record<string, readonly string[]> = {
    open: ['in_progress', 'resolved'],
    in_progress: ['open', 'resolved'],
    resolved: ['open'],
  };
  const { expectedStatus, status } = input;
  if (!Object.hasOwn(transitions, expectedStatus) || !transitions[expectedStatus].includes(status))
    return fail('Invalid finding transition');
  const collection = 'vulnerabilities';
  const policy = sdk.domains.hasPolicy(collection);
  if (sdk.config.app.environment === 'production' && !policy)
    return fail('Explicit domain policy required', 'FORBIDDEN', 403);
  return atomic(sdk.store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    const current = await tx.get<JsonRecord>(ctx.tenantId, collection, id);
    if (!current) return fail('Finding not found', 'NOT_FOUND', 404);
    if (current.status !== expectedStatus)
      return fail('Finding changed; reload before editing', 'CONFLICT', 409);
    if (policy) {
      await sdk.domains.mutate(ctx, collection, id, 'update', { status }, tx);
    } else {
      await tx.put(ctx.tenantId, collection, { ...current, id, status, updatedAt: now() });
    }
    await sdk.audit.record(
      ctx,
      'finding.status.updated',
      collection,
      id,
      { from: expectedStatus, to: status },
      tx,
    );
    const previous=await tx.get<{id:string;events:{from:string;to:string;actor:string;at:string}[];total:number}>(ctx.tenantId,'finding-transition-history',id);
    const events=[...(previous?.events??[]),{from:expectedStatus,to:status,actor:ctx.actorId,at:now()}].slice(-50);
    await tx.put(ctx.tenantId,'finding-transition-history',{id,events,total:(previous?.total??0)+1});
    return { id, status };
  });
}

export const managementStorageDomains = [
  'all',
  'documents',
  'reports',
  'attachments',
  'exports',
] as const;

export const managementExportDomains = [
  'organizations',
  'workspaces',
  'projects',
  'teams',
] as const;
type ExportCheckpoint = { id: string; actorId: string; collection: string; after?: string; exportId: string; sequence: number; previousDigest: string | null; expiresAt: number; receipt?: {digest:string; next?:string; rawNext?:string} };
const checkpointCollection = 'console-domain-export-checkpoints';

/** One independently downloadable, authorized metadata batch. No total record ceiling. */
export async function managementDomainExport(
  sdk: SaplingSDK,
  ctx: ActorContext,
  collection: string,
  cursor?: string,
  startId?: string,
) {
  if (!managementExportDomains.some((name) => name === collection))
    return fail('Invalid domain export collection');
  await sdk.access.require(ctx, 'console:domain-export');
  await sdk.access.require(ctx, 'data:export');
  await sdk.access.require(ctx, collection + ':read');
  if (!sdk.store.page) return fail('Cursor pagination unavailable', 'CONFIG_REQUIRED', 503);
  const policy = sdk.domains.hasPolicy(collection);
  if (sdk.config.app.environment === 'production' && !policy)
    return fail('Explicit domain export policy required', 'FORBIDDEN', 403);
  if (startId !== undefined && (cursor !== undefined || !/^[a-f0-9-]{36}$/.test(startId)))
    return fail('Invalid export start identifier');
  const checkpointId = cursor ?? (startId ? hash(JSON.stringify(['start',ctx.actorId,collection,startId])) : undefined);
  let checkpoint: ExportCheckpoint | undefined;
  if (startId && checkpointId) {
    checkpoint = await atomic(sdk.store,ctx.tenantId,async tx=>{
      await requireActiveTenant(tx,ctx.tenantId);
      await sdk.access.require(ctx,'console:domain-export',undefined,tx);
      await sdk.access.require(ctx,'data:export',undefined,tx);
      await sdk.access.require(ctx,collection+':read',undefined,tx);
      const old = await tx.get<ExportCheckpoint>(ctx.tenantId,checkpointCollection,checkpointId);
      if (old) {
        if (old.actorId!==ctx.actorId || old.collection!==collection || old.expiresAt<=Date.now())
          return fail('Invalid or expired export start');
        return old;
      }
      const created: ExportCheckpoint = {id:checkpointId,actorId:ctx.actorId,collection,exportId:randomUUID(),sequence:1,previousDigest:null,expiresAt:Date.now()+86400000};
      await tx.put(ctx.tenantId,checkpointCollection,created);
      return created;
    });
  }
  if (cursor !== undefined) {
    if (typeof cursor !== 'string' || !/^[a-f0-9-]{36}$/.test(cursor))
      return fail('Invalid or expired domain export cursor');
    checkpoint = await sdk.store.get<ExportCheckpoint>(ctx.tenantId, checkpointCollection, cursor);
    if (!checkpoint || checkpoint.actorId !== ctx.actorId || checkpoint.collection !== collection ||
        checkpoint.expiresAt <= Date.now())
      return fail('Invalid or expired domain export cursor');
  }
  const after = checkpoint?.after;
  const exportId = checkpoint?.exportId ?? randomUUID();
  const sequence = checkpoint?.sequence ?? 1;
  const previousDigest = checkpoint?.previousDigest ?? null;
  const limit = 100;
  const result = policy
    ? await sdk.domains.list(ctx, collection, { limit, after })
    : await sdk.store.page<JsonRecord>(ctx.tenantId, collection, limit, after);
  if (result.items.length > limit || (result.next && after && result.next <= after))
    return fail('Invalid export page', 'PROVIDER_INVALID', 502);
  const items = [];
  for (const row of result.items) {
    if (policy || (await sdk.access.has(ctx, collection + ':read', row)))
      items.push(project(row, ['id', 'name', 'status', 'createdAt', 'updatedAt']));
  }
  const digest = hash(JSON.stringify([exportId, sequence, previousDigest, collection, items]));
  const next = await atomic(sdk.store,ctx.tenantId,async tx=>{
    await requireActiveTenant(tx,ctx.tenantId);
    await sdk.access.require(ctx,'console:domain-export',undefined,tx);
    await sdk.access.require(ctx,'data:export',undefined,tx);
    await sdk.access.require(ctx,collection+':read',undefined,tx);
    const current = checkpointId ? await tx.get<ExportCheckpoint>(ctx.tenantId,checkpointCollection,checkpointId) : undefined;
    if (checkpointId && (!current || current.actorId!==ctx.actorId || current.collection!==collection || current.expiresAt<=Date.now()))
      return fail('Invalid or expired domain export cursor');
    if (current?.receipt) {
      if (current.receipt.digest!==digest || current.receipt.rawNext!==result.next)
        return fail('Export page changed; restart export', 'CONFLICT',409);
      return current.receipt.next;
    }
    let next: string | undefined;
    if (result.next) {
      next=randomUUID();
      await tx.put(ctx.tenantId,checkpointCollection,{
        id:next,actorId:ctx.actorId,collection,after:result.next,exportId,
        sequence:sequence+1,previousDigest:digest,expiresAt:checkpoint?.expiresAt??Date.now()+86400000,
      } satisfies ExportCheckpoint);
    }
    if (current) await tx.put(ctx.tenantId,checkpointCollection,{
      ...current,receipt:{digest,...(next&&{next}),...(result.next&&{rawNext:result.next})},
    });
    await sdk.audit.record(ctx,'tenant.export.page','data',undefined,{collection,rowCount:items.length},tx);
    return next;
  });
  return { items, next, manifest: { exportId, sequence, previousDigest, digest, complete: !next } };
}

/** Explicit bounded cleanup; scheduler/host can advance the returned cursor. Legal holds prevent deletion. */
export async function cleanupManagementExportCheckpoints(sdk:SaplingSDK,ctx:ActorContext,after?:string) {
  await sdk.access.require(ctx,'console:domain-export:cleanup');
  return atomic(sdk.store,ctx.tenantId,async tx=>{
    await requireActiveTenant(tx,ctx.tenantId);
    if (!tx.page) return fail('Cursor pagination unavailable','CONFIG_REQUIRED',503);
    if ((await tx.get<{active:boolean}>(ctx.tenantId,'legal-holds','current'))?.active)
      return fail('Legal hold active','LEGAL_HOLD',409);
    const page=await tx.page<ExportCheckpoint>(ctx.tenantId,checkpointCollection,100,after);
    let deleted=0;
    for(const row of page.items) if(row.expiresAt<=Date.now() && await tx.delete(ctx.tenantId,checkpointCollection,row.id))deleted++;
    return {deleted,next:page.next};
  });
}

/** Availability only: existing purchases and redemptions remain immutable. */
export async function managementCommerceAvailability(sdk:SaplingSDK,ctx:ActorContext,kind:'plans'|'coupons',input:{id:string;expected:string;availability:string}) {
  await sdk.access.requireService(ctx,'console:'+kind+':write');
  await sdk.access.requireService(ctx,'capabilities:'+(kind==='plans'?'SAAS-034':'SAAS-045')+':create');
  if(kind==='plans')await sdk.access.requireService(ctx,'plans:write');
  const id=text(input.id,'record id',200);
  if(!['active','inactive'].includes(input.expected)||!['active','inactive'].includes(input.availability)||input.expected===input.availability)return fail('Invalid availability transition');
  return atomic(sdk.store,ctx.tenantId,async tx=>{
    await requireActiveTenant(tx,ctx.tenantId);
    const row=await tx.get<JsonRecord>(ctx.tenantId,kind,id);
    if(!row)return fail('Commerce record not found','NOT_FOUND',404);
    if((row.availability??'active')!==input.expected)return fail('Commerce record changed','CONFLICT',409);
    await tx.put(ctx.tenantId,kind,{...row,id,availability:input.availability,updatedAt:now()});
    await sdk.audit.record(ctx,kind+'.availability.changed',kind,id,{from:input.expected,to:input.availability},tx);
    return {id,availability:input.availability};
  });
}

/** Bounded observation, not a billing-grade or transactionally consistent provider total. */
export async function managementStorageUsage(sdk:SaplingSDK,ctx:ActorContext,prefix:string) {
  await sdk.access.requireService(ctx,'console:storage-inventory:read');
  const startedAt=new Date().toISOString();
  let count=0,bytes=0,next:string|undefined;
  const cursors=new Set<string>();
  for(let n=0;n<4;n++){
    const page=await sdk.storage.page(ctx,prefix,50,next);
    for(const item of page.items){
      if(!Number.isSafeInteger(item.size)||item.size<0||!Number.isSafeInteger(bytes+item.size))return fail('Invalid storage size','PROVIDER_INVALID',502);
      count++;bytes+=item.size;
    }
    next=page.next;
    if(!next)break;
    if(cursors.has(next))return fail('Invalid storage continuation','PROVIDER_INVALID',502);
    cursors.add(next);
  }
  return {count,bytes,complete:!next,maxObjects:200,startedAt,checkedAt:new Date().toISOString()};
}

/** Bounded recent remediation history; canonical audit remains the durable audit trail. */
export async function managementFindingHistory(sdk:SaplingSDK,ctx:ActorContext,id:string) {
  await sdk.access.requireService(ctx,'console:security-findings:read');
  text(id,'finding id',200);
  const row=await sdk.store.get<JsonRecord>(ctx.tenantId,'vulnerabilities',id);
  if(!row)return fail('Finding not found','NOT_FOUND',404);
  if(sdk.domains.hasPolicy('vulnerabilities'))await sdk.domains.authorizeRecord(ctx,'vulnerabilities','read',row);
  else if(sdk.config.app.environment==='production')return fail('Explicit domain policy required','FORBIDDEN',403);
  const history=await sdk.store.get<{id:string;events:{from:string;to:string;actor:string;at:string}[];total:number}>(ctx.tenantId,'finding-transition-history',id);
  return {id,events:history?.events??[],truncated:(history?.total??0)>50};
}
