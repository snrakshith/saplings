import { timingSafeEqual } from 'node:crypto';
import type { FeatureAdapter, Store } from '../types.js';
import { atomic, fail, hash, object, sign, text } from '../runtime/primitives.js';
import type { Row } from '../runtime/primitives.js';
/** Invoke with original raw body and a server-resolved tenant. Never trust tenant IDs from callback input. */
export class RazorpayWebhookAdapter implements FeatureAdapter {
  constructor(
    private store: Store,
    private webhookSecret: string,
  ) {
    if (webhookSecret.length < 16) throw new Error('Webhook secret too short');
  }
  async execute(request: Parameters<FeatureAdapter['execute']>[0]) {
    if (request.featureId !== 'SAAS-050' || !['verify', 'reconcile'].includes(request.action))
      return fail('Unsupported action');
    const raw = text(request.input.rawBody, 'rawBody', 1000000),
      signature = text(request.input.signature, 'signature', 64);
    if (
      !/^[a-f0-9]{64}$/i.test(signature) ||
      !timingSafeEqual(
        Buffer.from(signature, 'hex'),
        Buffer.from(sign(raw, this.webhookSecret), 'hex'),
      )
    )
      return fail('Invalid webhook signature', 'UNAUTHENTICATED', 401);
    if (request.action === 'verify') return { valid: true };
    const event = object(JSON.parse(raw)),
      type = String(event.event),
      tenant = request.ctx.tenantId,
      eventId = hash(raw);
    return atomic(this.store, tenant, async (tx) => {
      if (await tx.get(tenant, 'payment-webhook-inbox', eventId))
        return { processed: false, duplicate: true };
      if (type === 'payment.captured') {
        const payment = object(object(object(event.payload).payment).entity),
          orderId = text(payment.order_id),
          paymentId = text(payment.id);
        const order = await tx.get<Row>(tenant, 'payment-orders', orderId);
        if (
          !order ||
          (order.provider ?? 'razorpay') !== 'razorpay' ||
          order.amountMinor !== payment.amount ||
          order.currency !== payment.currency ||
          payment.status !== 'captured' ||
          (order.paymentId && order.paymentId !== paymentId)
        )
          return fail('Order not matched to tenant and amount', 'PAYMENT_MISMATCH', 409);
        const old = await tx.get<Row>(tenant, 'verified-payments', paymentId);
        if (old && old.orderId !== orderId) return fail('Payment conflict', 'CONFLICT', 409);
        if (order.invoiceId) {
          const invoice = await tx.get<Row>(tenant, 'invoices', String(order.invoiceId));
          if (
            !invoice ||
            invoice.currency !== payment.currency ||
            invoice.totalMinor !== payment.amount ||
            (invoice.status !== 'open' && invoice.paymentId !== paymentId)
          )
            return fail('Invoice mismatch', 'PAYMENT_MISMATCH', 409);
          await tx.put(tenant, 'invoices', {
            ...invoice,
            status: 'paid',
            paymentId,
            paidAt: new Date().toISOString(),
          });
        }
        await tx.put(tenant, 'verified-payments', {
          ...old,
          id: paymentId,
          provider: 'razorpay',
          orderId,
          amountMinor: payment.amount,
          currency: payment.currency,
          status: 'captured',
        });
        await tx.put(tenant, 'payment-orders', { ...order, status: 'captured', paymentId });
        await tx.put(tenant, 'payment-webhook-inbox', { id: eventId, event: type });
        return { processed: true, paymentId };
      }
      if (['refund.processed', 'refund.failed'].includes(type)) {
        const refund = object(object(object(event.payload).refund).entity),
          refundId = text(refund.id),
          paymentId = text(refund.payment_id);
        const r = await tx.get<Row>(tenant, 'provider-refunds', refundId),
          payment = await tx.get<Row>(tenant, 'verified-payments', paymentId);
        if (
          !r ||
          !payment ||
          (payment.provider ?? 'razorpay') !== 'razorpay' ||
          (r.provider ?? 'razorpay') !== 'razorpay' ||
          r.paymentId !== paymentId ||
          r.amountMinor !== refund.amount
        )
          return fail('Refund not matched', 'PAYMENT_MISMATCH', 409);
        const state = type === 'refund.processed' ? 'processed' : 'failed';
        if (r.reconciled === true) {
          if (r.status !== state) return fail('Conflicting terminal refund state', 'CONFLICT', 409);
          return { processed: false, duplicate: true };
        }
        await tx.put(tenant, 'provider-refunds', { ...r, status: state, reconciled: true });
        const req = await tx.get<Row>(tenant, 'refund-requests', String(r.requestId));
        if (req)
          await tx.put(tenant, 'refund-requests', {
            ...req,
            status: state,
            result: { id: refundId, status: state },
            reconciled: true,
          });
        await tx.put(tenant, 'verified-payments', {
          ...payment,
          refundReservedMinor:
            state === 'failed'
              ? Math.max(0, Number(payment.refundReservedMinor ?? 0) - Number(r.amountMinor))
              : payment.refundReservedMinor,
          refundedMinor:
            state === 'processed'
              ? Number(payment.refundedMinor ?? 0) + Number(r.amountMinor)
              : Number(payment.refundedMinor ?? 0),
        });
        await tx.put(tenant, 'payment-webhook-inbox', { id: eventId, event: type });
        return { processed: true, refundId, status: state };
      }
      return { processed: false, reason: 'unsupported-event' };
    });
  }
}
