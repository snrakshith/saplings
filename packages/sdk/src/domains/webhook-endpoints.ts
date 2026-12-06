import type { ActorContext, Store } from '../types.js';
import {
  atomic,
  fail,
  integer,
  now,
  page,
  read,
  requireActiveTenant,
  scope,
  text,
} from '../runtime/primitives.js';
import type { Row } from '../runtime/primitives.js';
import { isIP } from 'node:net';

export class WebhookEndpointRegistry {
  constructor(
    private store: Store,
    private approvedEndpoints: readonly string[],
    private secretReferences: readonly string[],
    private registeredEvents: readonly string[],
  ) {}
  private authorize(ctx: ActorContext, write: boolean) {
    scope(ctx);
    if (
      ctx.impersonatorId ||
      !ctx.permissions?.includes('console:integration-inventory:' + (write ? 'write' : 'read'))
    )
      return fail('Webhook management permission required', 'FORBIDDEN', 403);
  }
  private endpoint(value: unknown) {
    const raw = text(value, 'endpoint', 2048);
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return fail('Invalid endpoint');
    }
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      url.hash ||
      url.search ||
      isIP(url.hostname.replace(/^\[|\]$/g, '')) ||
      !url.hostname.includes('.') ||
      /(^|\.)(localhost|local|internal|test|invalid)$/.test(url.hostname) ||
      !this.approvedEndpoints.includes(url.href)
    )
      return fail('Endpoint is not host-approved', 'FORBIDDEN', 403);
    return url.href;
  }
  private secret(value: unknown) {
    const ref = text(value, 'secret reference', 200);
    if (
      !/^host:[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(ref) ||
      ref.includes('..') ||
      !this.secretReferences.includes(ref)
    )
      return fail('Approved secret reference required', 'FORBIDDEN', 403);
    return ref;
  }
  private events(value: unknown) {
    if (
      !Array.isArray(value) ||
      value.length < 1 ||
      value.length > 100 ||
      new Set(value).size !== value.length ||
      value.some((v) => typeof v !== 'string' || !this.registeredEvents.includes(v))
    )
      return fail('Registered unique event types required');
    return value as string[];
  }
  async register(
    ctx: ActorContext,
    id: string,
    endpoint: string,
    secretReference: string,
    events: string[],
  ) {
    this.authorize(ctx, true);
    text(id, 'endpoint ID', 200);
    const data = {
      endpoint: this.endpoint(endpoint),
      secretReference: this.secret(secretReference),
      events: this.events(events),
    };
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      if (await tx.get<Row>(ctx.tenantId, 'webhook-endpoints', id))
        return fail('Endpoint already exists', 'CONFLICT', 409);
      const row = { id, ...data, status: 'active', revision: 1, updatedAt: now() };
      await tx.put(ctx.tenantId, 'webhook-endpoints', row);
      return this.project(row);
    });
  }
  async change(
    ctx: ActorContext,
    id: string,
    revision: number,
    action: 'rotate' | 'subscribe' | 'disable',
    value?: unknown,
  ) {
    this.authorize(ctx, true);
    integer(revision, 'revision', 1);
    return atomic(this.store, ctx.tenantId, async (tx) => {
      await requireActiveTenant(tx, ctx.tenantId);
      const old = await read(tx, ctx, 'webhook-endpoints', id);
      if (old.revision !== revision || old.status !== 'active')
        return fail('Stale or disabled endpoint', 'CONFLICT', 409);
      const change =
        action === 'rotate'
          ? { secretReference: this.secret(value) }
          : action === 'subscribe'
            ? { events: this.events(value) }
            : action === 'disable'
              ? { status: 'disabled' }
              : fail('Unknown action');
      const row = { ...old, ...change, revision: revision + 1, updatedAt: now() };
      await tx.put(ctx.tenantId, 'webhook-endpoints', row);
      return this.project(row);
    });
  }
  private project(row: Row) {
    return {
      id: row.id,
      endpoint: row.endpoint,
      events: row.events,
      status: row.status,
      revision: row.revision,
      updatedAt: row.updatedAt,
    };
  }
  async inventory(ctx: ActorContext, after?: string) {
    this.authorize(ctx, false);
    const result = await page(this.store, ctx, 'webhook-endpoints', { limit: 50, after });
    return { ...result, items: result.items.map((row) => this.project(row)) };
  }
  /** Trusted dispatchers must call before every attempt and enforce DNS/IP pinning and no redirects at transport. */
  async resolveForDelivery(ctx: ActorContext, id: string, event: string) {
    scope(ctx);
    await requireActiveTenant(this.store, ctx.tenantId);
    const row = await read(this.store, ctx, 'webhook-endpoints', id);
    if (row.status !== 'active' || !this.events(row.events).includes(event))
      return fail('Delivery not enabled', 'FORBIDDEN', 403);
    return {
      endpoint: this.endpoint(row.endpoint),
      secretReference: this.secret(row.secretReference),
      revision: row.revision,
    };
  }
}
