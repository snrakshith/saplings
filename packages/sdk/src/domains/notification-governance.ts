import type { ActorContext, Store } from '../types.js';
import {
  atomic,
  fail,
  hash,
  integer,
  now,
  page,
  read,
  requireActiveTenant,
  scope,
  text,
} from '../runtime/primitives.js';
import type { Row } from '../runtime/primitives.js';

const channels = ['email', 'sms', 'push', 'inapp'] as const;
type Channel = (typeof channels)[number];
function authorize(ctx: ActorContext, write: boolean) {
  scope(ctx);
  if (
    ctx.impersonatorId ||
    !ctx.permissions?.includes('console:notification-templates:' + (write ? 'write' : 'read'))
  )
    return fail('Notification management permission required', 'FORBIDDEN', 403);
}
function reference(value: unknown) {
  const ref = text(value, 'host reference', 200);
  if (!/^host:[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(ref) || ref.includes('..'))
    return fail('Approved host reference required');
  return ref;
}
export class NotificationGovernance {
  constructor(
    private store: Store,
    private approvedReferences: readonly string[],
  ) {}
  async publish(ctx: ActorContext, id: string, expectedRevision: number) {
    authorize(ctx, true);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const template = await read(tx, ctx, 'notification-templates', id);
      const revision = integer(template.revision ?? 0, 'revision');
      if (revision !== expectedRevision) return fail('Stale template revision', 'CONFLICT', 409);
      const key = hash(JSON.stringify([id, revision]));
      const existing = await tx.get<Row>(ctx.tenantId, 'notification-template-versions', key);
      if (existing) return existing;
      const row = {
        id: key,
        templateId: id,
        revision,
        name: text(template.name, 'name', 200),
        body: text(template.body, 'body', 4096),
        publishedBy: ctx.actorId,
        publishedAt: now(),
      };
      await tx.put(ctx.tenantId, 'notification-template-versions', row);
      return row;
    });
  }
  async configure(
    ctx: ActorContext,
    id: string,
    channel: Channel,
    hostReference: string,
    expectedRevision: number,
  ) {
    authorize(ctx, true);
    text(id, 'channel ID', 200);
    integer(expectedRevision, 'revision');
    if (!channels.includes(channel)) return fail('Unsupported channel');
    const ref = reference(hostReference);
    if (!this.approvedReferences.includes(ref))
      return fail('Unknown host reference', 'FORBIDDEN', 403);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const old = await tx.get<Row>(ctx.tenantId, 'notification-channels', id);
      if ((old?.revision ?? 0) !== expectedRevision)
        return fail('Stale channel revision', 'CONFLICT', 409);
      const row = {
        id,
        channel,
        hostReference: ref,
        revision: expectedRevision + 1,
        status: 'pending',
        requestedBy: ctx.actorId,
        updatedAt: now(),
      };
      await tx.put(ctx.tenantId, 'notification-channels', row);
      return row;
    });
  }
  async approve(ctx: ActorContext, id: string, revision: number) {
    scope(ctx);
    if (ctx.impersonatorId || !ctx.permissions?.includes('console:notification-channels:approve'))
      return fail('Channel reviewer permission required', 'FORBIDDEN', 403);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const row = await read(tx, ctx, 'notification-channels', id);
      if (row.status !== 'pending' || row.revision !== revision)
        return fail('Stale approval', 'CONFLICT', 409);
      if (row.requestedBy === ctx.actorId)
        return fail('Independent reviewer required', 'FORBIDDEN', 403);
      if (!this.approvedReferences.includes(String(row.hostReference)))
        return fail('Host reference no longer approved', 'FORBIDDEN', 403);
      const next = { ...row, status: 'active', approvedBy: ctx.actorId, approvedAt: now() };
      await tx.put(ctx.tenantId, 'notification-channels', next);
      return next;
    });
  }
  async inventory(
    ctx: ActorContext,
    collection: 'notification-channels' | 'notification-template-versions',
    after?: string,
  ) {
    authorize(ctx, false);
    if (!['notification-channels', 'notification-template-versions'].includes(collection))
      return fail('Unknown inventory');
    const result = await page(this.store, ctx, collection, { limit: 50, after });
    if (collection === 'notification-template-versions')
      return { ...result, items: result.items.map(({ body: _body, ...metadata }) => metadata) };
    return result;
  }
}
