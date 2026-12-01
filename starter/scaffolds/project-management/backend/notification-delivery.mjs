// Delivery uses the SDK's durable outbox relay, worker leases and bounded retry policy.
// Resolve the recipient's verified contact and preferences in the host callback, not the browser.
export function projectDeliveryHandler(deliver) {
  if (typeof deliver !== 'function') throw new Error('External delivery callback required');
  return async (ctx, input, signal) => {
    if (
      typeof input.recipient !== 'string' ||
      !input.recipient.trim() ||
      input.recipient.length > 200 ||
      typeof input.body !== 'string' ||
      Buffer.byteLength(input.body) > 8192 ||
      typeof input.notificationId !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(input.notificationId) ||
      ctx.correlationId !== 'outbox:project-notification:' + input.notificationId
    )
      throw new Error('Invalid delivery event');
    if (signal.aborted) throw new Error('Delivery aborted');
    await deliver({
      tenantId: ctx.tenantId,
      recipientId: input.recipient,
      body: input.body,
      idempotencyKey: ctx.correlationId,
      signal,
    });
  };
}
