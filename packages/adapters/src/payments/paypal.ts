import { createHash } from 'node:crypto';
import {
  commitVerifiedProviderCapture,
  type ActorContext,
  type PaymentAdapter,
  type PaymentOrderInput,
  type PaymentRefundInput,
  type PaymentResult,
  type Store,
} from '@saplings/sdk';
import { createHttp, credential, json, record, type HttpOptions } from '../internal/http.js';

type Order = {
  id: string;
  provider?: string;
  amountMinor: number;
  currency: string;
  reference: string;
  invoiceId?: string;
  paymentId?: string;
  status?: string;
};
const digest = (parts: unknown[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const id = (value: unknown) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(value))
    throw new Error('Invalid PayPal reference');
  return value;
};
const decimals: Readonly<Record<string, number>> = {
  USD: 2,
  EUR: 2,
  GBP: 2,
  CAD: 2,
  AUD: 2,
  NZD: 2,
  SGD: 2,
  HKD: 2,
  JPY: 0,
};
function amount(minor: number, currency: string) {
  const places = Object.hasOwn(decimals, currency) ? decimals[currency] : undefined;
  if (places === undefined || !Number.isSafeInteger(minor) || minor < 1)
    throw new Error('Unsupported PayPal currency or amount');
  const digits = String(minor).padStart(places + 1, '0');
  return {
    currency_code: currency,
    value: places ? digits.slice(0, -places) + '.' + digits.slice(-places) : digits,
  };
}
function sameAmount(value: unknown, minor: number, currency: string) {
  const expected = amount(minor, currency);
  const actual = record(value);
  return actual.currency_code === expected.currency_code && actual.value === expected.value;
}
const customId = (tenant: string, order: Pick<Order, 'reference' | 'amountMinor' | 'currency'>) =>
  digest([tenant, order.reference, order.amountMinor, order.currency]);

/** Single-purchase-unit PayPal Checkout. Sandbox is the default; host must approve live mode. */
export class PayPalAdapter implements PaymentAdapter {
  readonly name = 'paypal';
  private request;
  private origin;
  constructor(
    private options: HttpOptions & {
      store: Store;
      accessToken: () => string | Promise<string>;
      allowLive?: boolean;
      authorizeCapture: (ctx: ActorContext) => boolean | Promise<boolean>;
      webhookId?: string;
      /** Operator-owned lookup of a lost refund receipt. Returned ID is independently verified. */
      recoverRefundId?: (input: {
        tenantId: string;
        paymentId: string;
        marker: string;
      }) => Promise<string | undefined>;
    },
  ) {
    if (!options.store.transaction || typeof options.authorizeCapture !== 'function')
      throw new Error('Transactional store and capture authorization required');
    this.origin =
      options.allowLive === true ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
    this.request = createHttp(options);
  }
  private async call(path: string, body?: unknown, requestId?: string) {
    return json(
      await this.request(this.origin + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: 'Bearer ' + credential(await this.options.accessToken()),
          'content-type': 'application/json',
          prefer: 'return=representation',
          ...(requestId ? { 'PayPal-Request-Id': requestId.slice(0, 32) } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  }
  private verifyOrder(remote: Record<string, unknown>, tenant: string, order: Order) {
    if (
      remote.id !== order.id ||
      remote.intent !== 'CAPTURE' ||
      !Array.isArray(remote.purchase_units) ||
      remote.purchase_units.length !== 1
    )
      throw new Error('PayPal order mismatch');
    const unit = record(remote.purchase_units[0]);
    if (
      unit.custom_id !== customId(tenant, order) ||
      !sameAmount(unit.amount, order.amountMinor, order.currency)
    )
      throw new Error('PayPal amount or tenant mismatch');
    return unit;
  }
  private orderKey(input: PaymentOrderInput) {
    if (!input.tenantId || !input.idempotencyKey || !input.reference)
      throw new Error('Tenant and stable payment request required');
    return digest(['paypal-order', input.tenantId, input.idempotencyKey]);
  }
  async createOrder(input: PaymentOrderInput): Promise<PaymentResult> {
    const key = this.orderKey(input);
    const remote = await this.call(
      '/v2/checkout/orders',
      {
        intent: 'CAPTURE',
        purchase_units: [
          {
            custom_id: customId(input.tenantId, input),
            amount: amount(input.amountMinor, input.currency),
          },
        ],
      },
      key,
    );
    const orderId = id(remote.id);
    this.verifyOrder(remote, input.tenantId, { ...input, id: orderId });
    if (!['CREATED', 'PAYER_ACTION_REQUIRED', 'APPROVED'].includes(String(remote.status)))
      throw new Error('Unexpected PayPal order state');
    await this.options.store.put(input.tenantId, 'paypal-order-receipts', {
      id: key,
      orderId,
      fingerprint: customId(input.tenantId, input),
    });
    return {
      id: orderId,
      status: String(remote.status),
      provider: 'paypal',
      checkoutSessionId: orderId,
    };
  }
  async recoverOrder(input: PaymentOrderInput): Promise<PaymentResult> {
    const receipt = await this.options.store.get<{ orderId: string; fingerprint: string }>(
      input.tenantId,
      'paypal-order-receipts',
      this.orderKey(input),
    );
    if (!receipt || receipt.fingerprint !== customId(input.tenantId, input))
      throw new Error('PayPal order requires operator reconciliation');
    const orderId = id(receipt.orderId);
    const remote = await this.call('/v2/checkout/orders/' + orderId);
    this.verifyOrder(remote, input.tenantId, { ...input, id: orderId });
    return {
      id: orderId,
      status: String(remote.status),
      provider: 'paypal',
      checkoutSessionId: orderId,
    };
  }
  private async localOrder(store: Store, tenant: string, orderId: string) {
    const order = await store.get<Order>(tenant, 'payment-orders', id(orderId));
    if (!order || order.provider !== 'paypal') throw new Error('PayPal tenant order not found');
    return order;
  }
  private verifiedCapture(unit: Record<string, unknown>, order: Order, paymentId?: string) {
    const captures = record(unit.payments).captures;
    if (!Array.isArray(captures) || captures.length !== 1)
      throw new Error('PayPal capture not final');
    const capture = record(captures[0]);
    const captureId = id(capture.id);
    if (
      (paymentId && captureId !== paymentId) ||
      capture.status !== 'COMPLETED' ||
      capture.final_capture !== true ||
      !sameAmount(capture.amount, order.amountMinor, order.currency)
    )
      throw new Error('PayPal capture not matched or completed');
    return captureId;
  }
  async reconcilePayment(store: Store, ctx: ActorContext, orderId: string, paymentId: string) {
    const order = await this.localOrder(store, ctx.tenantId, orderId);
    const remote = await this.call('/v2/checkout/orders/' + order.id);
    const unit = this.verifyOrder(remote, ctx.tenantId, order);
    if (remote.status !== 'COMPLETED') throw new Error('PayPal order not completed');
    const captureId = this.verifiedCapture(unit, order, id(paymentId));
    return commitVerifiedProviderCapture(store, ctx, 'paypal', order, captureId);
  }
  /** Trusted server route after buyer approval. A durable claim prevents blind capture retries. */
  async captureOrder(ctx: ActorContext, orderId: string) {
    if (
      !ctx.tenantId ||
      !ctx.actorId ||
      ctx.impersonatorId ||
      !(await this.options.authorizeCapture(ctx))
    )
      throw new Error('Capture denied');
    const store = this.options.store;
    const order = await this.localOrder(store, ctx.tenantId, orderId);
    const before = await this.call('/v2/checkout/orders/' + order.id);
    const unit = this.verifyOrder(before, ctx.tenantId, order);
    if (before.status === 'COMPLETED')
      return this.reconcilePayment(store, ctx, order.id, this.verifiedCapture(unit, order));
    if (before.status !== 'APPROVED') throw new Error('PayPal buyer approval required');
    const claim = digest(['paypal-capture', ctx.tenantId, order.id]);
    await store.transaction!(ctx.tenantId, async (tx) => {
      const existing = await tx.get(ctx.tenantId, 'paypal-capture-claims', claim);
      const current = await this.localOrder(tx, ctx.tenantId, order.id);
      const profile = await tx.get<{ status: string }>(ctx.tenantId, 'tenant-profile', 'profile');
      if (
        existing ||
        current.paymentId ||
        (profile && profile.status !== 'active') ||
        current.amountMinor !== order.amountMinor ||
        current.currency !== order.currency ||
        current.reference !== order.reference
      )
        throw new Error('PayPal capture pending reconciliation or denied');
      await tx.put(ctx.tenantId, 'paypal-capture-claims', { id: claim, orderId: order.id });
    });
    const captured = await this.call('/v2/checkout/orders/' + order.id + '/capture', {}, claim);
    const capturedUnit = this.verifyOrder(captured, ctx.tenantId, order);
    return this.reconcilePayment(store, ctx, order.id, this.verifiedCapture(capturedUnit, order));
  }
  /** Host must resolve tenant from a trusted provider-account/order mapping, not the event body. */
  async receiveWebhook(ctx: ActorContext, raw: Uint8Array, headers: Headers) {
    if (!this.options.webhookId || !ctx.tenantId || !ctx.actorId || ctx.impersonatorId)
      throw new Error('Trusted PayPal webhook context required');
    if (!(raw instanceof Uint8Array) || raw.byteLength > 1048576)
      throw new Error('Invalid webhook body');
    const header = (name: string, limit: number) => {
      const value = headers.get(name);
      if (!value || value.length > limit || /[\r\n]/.test(value))
        throw new Error('Missing or invalid PayPal webhook header');
      return value;
    };
    const transmissionTime = header('paypal-transmission-time', 100);
    const timestamp = Date.parse(transmissionTime);
    if (
      !Number.isFinite(timestamp) ||
      timestamp > Date.now() + 300000 ||
      timestamp < Date.now() - 7 * 86400000
    )
      throw new Error('PayPal webhook timestamp outside accepted window');
    const event = record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)));
    if (typeof event.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(event.id))
      throw new Error('Invalid PayPal event ID');
    const verified = await this.call('/v1/notifications/verify-webhook-signature', {
      auth_algo: header('paypal-auth-algo', 100),
      cert_url: header('paypal-cert-url', 2048),
      transmission_id: header('paypal-transmission-id', 128),
      transmission_sig: header('paypal-transmission-sig', 2048),
      transmission_time: transmissionTime,
      webhook_id: this.options.webhookId,
      webhook_event: event,
    });
    if (verified.verification_status !== 'SUCCESS')
      throw new Error('PayPal webhook signature rejected');
    if (event.event_type !== 'PAYMENT.CAPTURE.COMPLETED')
      return { processed: false, reason: 'unsupported-event' };
    const resource = record(event.resource);
    const related = record(record(resource.supplementary_data).related_ids);
    // Fetch and validate the provider order independently; local capture reconciliation is atomic
    // and idempotent across duplicate webhook deliveries.
    return this.reconcilePayment(this.options.store, ctx, id(related.order_id), id(resource.id));
  }

  private async refundContext(input: PaymentRefundInput) {
    const store = this.options.store;
    const order = await this.localOrder(store, input.tenantId, id(input.orderId));
    const payment = await store.get<{ orderId: string; status: string; provider: string }>(
      input.tenantId,
      'verified-payments',
      id(input.paymentId),
    );
    if (
      !payment ||
      payment.orderId !== order.id ||
      payment.status !== 'captured' ||
      payment.provider !== 'paypal' ||
      !input.idempotencyKey ||
      !Number.isSafeInteger(input.amountMinor) ||
      input.amountMinor! < 1 ||
      input.amountMinor! > order.amountMinor
    )
      throw new Error('Verified PayPal refund reservation required');
    const key = digest(['paypal-refund', input.tenantId, input.idempotencyKey]);
    return { order, key, amount: amount(input.amountMinor!, order.currency) };
  }
  private verifyRefund(
    remote: Record<string, unknown>,
    input: PaymentRefundInput,
    order: Order,
    key: string,
  ) {
    if (
      remote.invoice_id !== key ||
      !sameAmount(remote.amount, input.amountMinor!, order.currency) ||
      !Array.isArray(remote.links) ||
      !remote.links.some((link) => {
        const item = record(link);
        return (
          item.rel === 'up' &&
          typeof item.href === 'string' &&
          new URL(item.href).pathname === '/v2/payments/captures/' + input.paymentId
        );
      })
    )
      throw new Error('PayPal refund mismatch');
    const status = String(remote.status);
    if (!['COMPLETED', 'PENDING', 'FAILED', 'CANCELLED'].includes(status))
      throw new Error('Invalid PayPal refund status');
    return {
      id: id(remote.id),
      provider: 'paypal',
      status: status === 'COMPLETED' ? 'processed' : status === 'PENDING' ? 'pending' : 'failed',
    };
  }
  async refund(input: PaymentRefundInput): Promise<PaymentResult> {
    const { order, key, amount: value } = await this.refundContext(input);
    const remote = await this.call(
      '/v2/payments/captures/' + id(input.paymentId) + '/refund',
      { amount: value, invoice_id: key },
      key,
    );
    const result = this.verifyRefund(remote, input, order, key);
    await this.options.store.put(input.tenantId, 'paypal-refund-receipts', {
      id: key,
      refundId: result.id,
    });
    return result;
  }
  async recoverRefund(input: PaymentRefundInput): Promise<PaymentResult> {
    const { order, key } = await this.refundContext(input);
    const receipt = await this.options.store.get<{ refundId: string }>(
      input.tenantId,
      'paypal-refund-receipts',
      key,
    );
    const refundId =
      receipt?.refundId ??
      (await this.options.recoverRefundId?.({
        tenantId: input.tenantId,
        paymentId: input.paymentId,
        marker: key,
      }));
    if (!refundId) throw new Error('PayPal refund requires operator reconciliation');
    const remote = await this.call('/v2/payments/refunds/' + id(refundId));
    if (remote.id !== refundId) throw new Error('PayPal refund identity mismatch');
    const verified = this.verifyRefund(remote, input, order, key);
    await this.options.store.put(input.tenantId, 'paypal-refund-receipts', { id: key, refundId });
    return verified;
  }
}
