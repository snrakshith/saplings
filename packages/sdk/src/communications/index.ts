/** Canonical delivery, notification governance and webhook APIs remain in their existing modules. */
export { NotificationService } from '../integrations/integrations.js';
export { NotificationGovernance } from '../domains/notification-governance.js';
export { sendInAppNotification } from '../domains/notifications.js';
export type Channel = 'email' | 'sms' | 'push' | 'in-app' | 'webhook';
export interface Template {
  id: string;
  version: number;
  locale: string;
  body: string;
}
/** Pure template renderer; host selects the approved tenant-scoped template before rendering. */
export function renderCommunicationTemplate(
  template: Template,
  variables: Readonly<Record<string, string>>,
) {
  return template.body.replace(/\{([\w-]+)\}/g, (_, key: string) => {
    if (!Object.hasOwn(variables, key) || typeof variables[key] !== 'string')
      throw new Error('Unbound template variable: ' + key);
    return variables[key];
  });
}

export { NotificationRetry, retryJobKey } from '../domains/notification-retry.js';
import type { ActorContext, Store } from '../types.js';
import {
  atomic,
  fail,
  hash,
  integer,
  scope,
  text,
  requireActiveTenant,
} from '../runtime/primitives.js';
import type { Row } from '../runtime/primitives.js';
/** Resolve a published template and recipient preferences before handing off to an idempotent delivery worker. No direct provider effect. */
export async function prepareCommunication(
  store: Store,
  ctx: ActorContext,
  input: {
    templateId: string;
    revision: number;
    subjectId: string;
    channel: 'email' | 'sms' | 'push' | 'inapp';
    variables: Record<string, string>;
  },
  authorize: (ctx: ActorContext, permission: string) => Promise<void>,
) {
  scope(ctx);
  await authorize(ctx, 'notifications:send');
  text(input.templateId, 'template', 200);
  text(input.subjectId, 'recipient', 200);
  integer(input.revision, 'revision');
  if (!['email', 'sms', 'push', 'inapp'].includes(input.channel)) return fail('Invalid channel');
  return atomic(store, ctx.tenantId, async (tx) => {
    await requireActiveTenant(tx, ctx.tenantId);
    const pref = await tx.get<Row>(
      ctx.tenantId,
      'notification-preferences',
      hash(input.subjectId + ':' + input.channel),
    );
    if (pref?.enabled === false) return { status: 'suppressed' as const };
    const template = await tx.get<Row>(
      ctx.tenantId,
      'notification-template-versions',
      hash(JSON.stringify([input.templateId, input.revision])),
    );
    if (!template) return fail('Published template not found', 'NOT_FOUND', 404);
    const body = renderCommunicationTemplate(
      {
        id: input.templateId,
        version: input.revision,
        locale: '',
        body: text(template.body, 'body', 4096),
      },
      input.variables,
    );
    return { status: 'ready' as const, body };
  });
}

import { Automation } from '../workflows/automation.js';
export interface CommunicationRequest {
  templateId: string;
  revision: number;
  subjectId: string;
  channel: 'email' | 'sms' | 'push' | 'inapp';
  variables: Record<string, string>;
}
/** Host resolves recipient identity and deduplicates the stable key durably, even after ambiguous timeouts. */
export type CommunicationDeliveryDriver = (
  input: {
    tenantId: string;
    subjectId: string;
    channel: CommunicationRequest['channel'];
    body: string;
    idempotencyKey: string;
  },
  signal: AbortSignal,
) => Promise<{ id: string }>;
type Intent = {
  id: string;
  actorId: string;
  fingerprint: string;
  request: CommunicationRequest;
  status: 'queued' | 'sent' | 'suppressed';
  receipt?: string;
};
export class CommunicationQueue {
  constructor(
    private readonly store: Store,
    private readonly authorize: (ctx: ActorContext, permission: string) => Promise<void>,
  ) {}
  async enqueue(ctx: ActorContext, key: string, input: CommunicationRequest) {
    scope(ctx);
    await this.authorize(ctx, 'notifications:send');
    text(key, 'key', 200);
    text(input.subjectId, 'subject', 200);
    text(input.templateId, 'template', 200);
    integer(input.revision, 'revision');
    if (
      !['email', 'sms', 'push', 'inapp'].includes(input.channel) ||
      !input.variables ||
      typeof input.variables !== 'object' ||
      Array.isArray(input.variables)
    )
      return fail('Invalid communication');
    const raw = JSON.stringify({
      templateId: input.templateId,
      revision: input.revision,
      subjectId: input.subjectId,
      channel: input.channel,
      variables: input.variables,
    });
    if (Buffer.byteLength(raw) > 16384) return fail('Communication too large');
    const id = hash(JSON.stringify([ctx.actorId, key])),
      fingerprint = hash(raw);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const old = await tx.get<Intent>(ctx.tenantId, 'communication-intents', id);
      if (old) {
        if (old.fingerprint !== fingerprint)
          return fail('Communication key conflict', 'CONFLICT', 409);
        return { id, status: old.status };
      }
      const request = JSON.parse(raw) as CommunicationRequest;
      await tx.put(ctx.tenantId, 'communication-intents', {
        id,
        actorId: ctx.actorId,
        fingerprint,
        request,
        status: 'queued',
      });
      await new Automation(tx).enqueue(ctx, {
        type: 'communication.deliver',
        idempotencyKey: 'communication:' + id,
        payload: { intentId: id },
      });
      return { id, status: 'queued' as const };
    });
  }
}
/** Only invoked by the configured worker. Rechecks current preferences immediately before dispatch. */
export async function deliverCommunication(
  store: Store,
  ctx: ActorContext,
  id: string,
  driver: CommunicationDeliveryDriver,
  signal: AbortSignal,
) {
  scope(ctx);
  text(id, 'intent', 200);
  await requireActiveTenant(store, ctx.tenantId);
  const intent = await store.get<Intent>(ctx.tenantId, 'communication-intents', id);
  if (!intent) return fail('Communication not found', 'NOT_FOUND', 404);
  if (intent.status !== 'queued') return { status: intent.status };
  const prepared = await prepareCommunication(store, ctx, intent.request, async () => {});
  signal.throwIfAborted();
  const result =
    prepared.status === 'suppressed'
      ? undefined
      : await driver(
          {
            tenantId: ctx.tenantId,
            subjectId: intent.request.subjectId,
            channel: intent.request.channel,
            body: prepared.body,
            idempotencyKey: hash(JSON.stringify([ctx.tenantId, id])),
          },
          signal,
        );
  if (result) text(result.id, 'provider receipt', 200);
  return atomic(store, ctx.tenantId, async (tx) => {
    const current = await tx.get<Intent>(ctx.tenantId, 'communication-intents', id);
    if (!current) return fail('Communication missing', 'NOT_FOUND', 404);
    if (current.status !== 'queued') {
      if (result && current.receipt !== result.id)
        return fail('Conflicting provider receipt', 'CONFLICT', 409);
      return { status: current.status };
    }
    const status = result ? ('sent' as const) : ('suppressed' as const);
    await tx.put(ctx.tenantId, 'communication-intents', {
      ...current,
      status,
      ...(result ? { receipt: result.id } : {}),
    });
    return { status };
  });
}

import { sendInAppNotification } from '../domains/notifications.js';
/** Uses the existing SDK inbox, not a parallel notification collection. */
export function communicationDriver(
  store: Store,
  ctx: ActorContext,
  external?: CommunicationDeliveryDriver,
): CommunicationDeliveryDriver {
  return async (input, signal) => {
    scope(ctx);
    signal.throwIfAborted();
    if (input.tenantId !== ctx.tenantId) return fail('Delivery tenant mismatch', 'FORBIDDEN', 403);
    if (input.channel === 'inapp') {
      const row = await sendInAppNotification(store, ctx, {
        to: input.subjectId,
        body: input.body,
        eventKey: input.idempotencyKey,
      });
      return { id: row.id };
    }
    if (!external) return fail('External notification driver required', 'CONFIG_REQUIRED', 503);
    return external(input, signal);
  };
}
