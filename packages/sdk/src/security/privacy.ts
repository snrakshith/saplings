import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { ActorContext } from '../types.js';
import { hash, scope, text, redact } from '../runtime/primitives.js';
import { AccessService } from '../kingsman/saas-access.js';
export { AccessService } from '../kingsman/saas-access.js';
export type DataClass = 'public' | 'internal' | 'confidential' | 'restricted';
export type Decision = { allowed: boolean; reason: string };
/** Tenant boundary first, then canonical Kingsman permission policy. */
export async function authorize(
  access: AccessService,
  ctx: ActorContext,
  permission: string,
  resourceTenantId: string,
  resource?: Record<string, unknown>,
): Promise<Decision> {
  scope(ctx);
  text(permission, 'permission', 200);
  if (ctx.tenantId !== resourceTenantId) return { allowed: false, reason: 'tenant-boundary' };
  const allowed = await access.has(ctx, permission, resource);
  return { allowed, reason: allowed ? 'policy-allowed' : 'policy-denied' };
}
export function sign(data: string, key: Uint8Array) {
  if (key.byteLength < 32) throw Error('Signing key too short');
  return createHmac('sha256', key).update(data).digest('hex');
}
export function verify(data: string, signature: string, key: Uint8Array) {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  return timingSafeEqual(Buffer.from(sign(data, key), 'hex'), Buffer.from(signature, 'hex'));
}
export const digest = hash;
export const generateLocalSigningKey = () => randomBytes(32);
export function mayLog(value: DataClass) {
  return value === 'public' || value === 'internal';
}
export function redactForLogging(value: unknown, classification: DataClass) {
  return mayLog(classification) ? redact(value) : '[REDACTED]';
}
