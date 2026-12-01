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

/** Compose an existing notification adapter with a trusted, tenant-scoped consent lookup. */
export function createVerifiedNotificationDelivery({ adapter, resolveContact }) {
  if (typeof adapter?.send !== 'function' || typeof resolveContact !== 'function')
    throw new Error('Notification adapter and verified contact resolver required');
  return async ({ tenantId, recipientId, body, idempotencyKey, signal }) => {
    if (signal.aborted) throw new Error('Delivery aborted');
    const contact = await resolveContact({ tenantId, recipientId, signal });
    if (
      !contact ||
      contact.tenantId !== tenantId ||
      contact.recipientId !== recipientId ||
      contact.verified !== true ||
      contact.consent !== true
    )
      return; // Intentional suppression; never send to an unverified or opted-out contact.
    const validEmail =
      contact.channel === 'email' &&
      typeof contact.address === 'string' &&
      contact.address.length <= 254 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.address);
    const validSms = contact.channel === 'sms' && /^\+[1-9][0-9]{7,14}$/.test(contact.address);
    if (!validEmail && !validSms) throw new Error('Invalid verified contact');
    if (signal.aborted) throw new Error('Delivery aborted');
    const result = await adapter.send({
      tenantId,
      channel: contact.channel,
      to: contact.address,
      subject: 'Project workspace notification',
      body,
      idempotencyKey,
      signal,
    });
    if (!result || !['sent', 'queued'].includes(result.status) || !result.id)
      throw new Error('Provider did not accept delivery');
  };
}
