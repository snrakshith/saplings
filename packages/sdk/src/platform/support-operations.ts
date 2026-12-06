import type { ActorContext, JsonRecord, Store } from '../types.js';
import type { SaplingSDK } from '../index.js';
import {
  atomic,
  fail,
  hash,
  insert,
  integer,
  now,
  read,
  requireActiveTenant,
  scope,
  text,
} from '../runtime/primitives.js';
import type { Row } from '../runtime/primitives.js';

export type SupportPolicy = { targetMs: number };
const commentCollection = (id: string, internal: boolean) =>
  'ticket-comments:' + hash(id) + ':' + (internal ? 'internal' : 'public');
const terminal = (row: Row) => ['resolved', 'closed'].includes(String(row.status));
function sla(sdk: SaplingSDK, row: Row, at = Date.now()) {
  const policy = sdk.config.services?.supportSla;
  if (!policy) return null;
  const target = integer(policy.targetMs, 'SLA milliseconds', 60000, 30 * 86400000);
  const opened = Date.parse(String(row.createdAt));
  if (!Number.isFinite(opened) || opened > at) return null;
  const dueAt = opened + target;
  return {
    dueAt: new Date(dueAt).toISOString(),
    overdue: !terminal(row) && at >= dueAt,
    remainingMs: terminal(row) ? 0 : Math.max(0, dueAt - at),
    targetMs: target,
    escalatedAt: row.slaEscalatedAt ?? null,
  };
}
async function ticket(
  sdk: SaplingSDK,
  ctx: ActorContext,
  store: Store,
  id: unknown,
  operator: boolean,
) {
  scope(ctx);
  await requireActiveTenant(store, ctx.tenantId);
  const row = await read(store, ctx, 'tickets', id);
  if (operator) {
    await sdk.access.requireService(ctx, 'console:support-tickets:read', undefined, store);
    if (row.requester !== ctx.actorId) await sdk.access.require(ctx, 'tickets:manage', row, store);
  } else if (row.requester !== ctx.actorId) return fail('Ticket not found', 'NOT_FOUND', 404);
  return row;
}
function publicComment(row: Row) {
  return { id: row.id, body: row.body, createdAt: row.createdAt, author: row.authorKind };
}
export async function supportTicketDetail(
  sdk: SaplingSDK,
  ctx: ActorContext,
  input: { id: unknown; after?: unknown; internal?: boolean },
  operator = false,
) {
  return atomic(sdk.store, ctx.tenantId, async (tx) => {
    const row = await ticket(sdk, ctx, tx, input.id, operator);
    if (!tx.page) return fail('Cursor pagination required', 'CONFIG_REQUIRED', 503);
    if (input.internal && !operator)
      return fail('Internal notes are not customer-visible', 'FORBIDDEN', 403);
    if (input.internal) await sdk.access.require(ctx, 'tickets:manage', row, tx);
    const after = input.after === undefined ? undefined : text(input.after, 'comment cursor', 512);
    const page = await tx.page<Row>(
      ctx.tenantId,
      commentCollection(row.id, input.internal === true),
      50,
      after,
    );
    return {
      id: row.id,
      subject: row.subject,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      comments: page.items.map(publicComment),
      next: page.next ?? null,
      ...(operator && {
        sla: sla(sdk, row),
        canComment: !terminal(row) && (await sdk.access.has(ctx, 'tickets:manage', row, tx)),
        canEscalate:
          !row.slaEscalatedAt &&
          sla(sdk, row)?.overdue === true &&
          sdk.automation.registered('support.escalate') &&
          (await sdk.access.has(ctx, 'tickets:manage', row, tx)),
      }),
    };
  });
}
export async function addSupportComment(
  sdk: SaplingSDK,
  ctx: ActorContext,
  input: JsonRecord,
  operator = false,
) {
  if (
    Object.keys(input).length !== 4 ||
    typeof input.internal !== 'boolean' ||
    typeof input.key !== 'string' ||
    !/^[A-Za-z0-9_-]{16,128}$/.test(input.key)
  )
    return fail('Invalid comment request');
  if (input.internal && !operator)
    return fail('Internal notes are operator-only', 'FORBIDDEN', 403);
  const message = text(input.body, 'comment', 2000).trim();
  if (Buffer.byteLength(message) > 8000) return fail('Comment too large');
  return atomic(sdk.store, ctx.tenantId, async (tx) => {
    const row = await ticket(sdk, ctx, tx, input.id, operator);
    if (operator) await sdk.access.require(ctx, 'tickets:manage', row, tx);
    const collection = commentCollection(row.id, input.internal === true);
    const id = hash(JSON.stringify([ctx.actorId, row.id, input.key]));
    const receipt = await tx.get<Row>(ctx.tenantId, 'ticket-comment-receipts', id);
    if (receipt) {
      if (receipt.digest !== hash(JSON.stringify([message, input.internal])))
        return fail('Comment key conflict', 'CONFLICT', 409);
      const previous = await tx.get<Row>(ctx.tenantId, collection, id);
      if (!previous) return fail('Comment receipt missing', 'CONFLICT', 409);
      return publicComment(previous);
    }
    if (terminal(row)) return fail('Ticket is closed', 'CONFLICT', 409);
    const comment = await insert(
      tx,
      ctx,
      collection,
      { body: message, authorKind: operator ? 'support' : 'customer' },
      id,
    );
    await tx.put(ctx.tenantId, 'ticket-comment-receipts', {
      id,
      digest: hash(JSON.stringify([message, input.internal])),
    });
    await sdk.audit.record(
      ctx,
      'ticket.comment.added',
      'tickets',
      row.id,
      { commentId: id, internal: input.internal },
      tx,
    );
    return publicComment(comment);
  });
}
export async function requestSupportEscalation(sdk: SaplingSDK, ctx: ActorContext, id: unknown) {
  const row = await ticket(sdk, ctx, sdk.store, id, true);
  await sdk.access.require(ctx, 'tickets:manage', row);
  if (!sdk.automation.registered('support.escalate') || !sdk.config.services?.supportSla)
    return fail('Escalation handler is not configured', 'CONFIG_REQUIRED', 503);
  if (sla(sdk, row)?.overdue !== true) return fail('Ticket SLA not overdue', 'CONFLICT', 409);
  const key = hash(JSON.stringify(['support.escalate', row.id, row.createdAt]));
  const job = await sdk.automation.enqueue(ctx, {
    type: 'support.escalate',
    idempotencyKey: key,
    payload: { ticketId: row.id, openedAt: row.createdAt },
  });
  return { id: job.id, status: job.status };
}
/** Registered worker revalidates the ticket and elapsed-time policy inside its effect transaction. */
export async function executeSupportEscalation(
  sdk: SaplingSDK,
  ctx: ActorContext,
  input: JsonRecord,
) {
  return atomic(sdk.store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    const row = await read(tx, ctx, 'tickets', input.ticketId);
    if (
      row.createdAt !== input.openedAt ||
      terminal(row) ||
      row.slaEscalatedAt ||
      sla(sdk, row)?.overdue !== true
    )
      return { escalated: false };
    const at = now();
    await tx.put(ctx.tenantId, 'tickets', { ...row, slaEscalatedAt: at, updatedAt: at });
    await sdk.audit.record(
      ctx,
      'ticket.sla.escalated',
      'tickets',
      row.id,
      { dueAt: sla(sdk, row)?.dueAt },
      tx,
    );
    return { escalated: true };
  });
}
