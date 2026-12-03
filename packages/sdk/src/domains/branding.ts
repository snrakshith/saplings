import { fail } from '../runtime/primitives.js';

/** Normalize ASCII DNS names only. Host must verify ownership, uniqueness and TLS separately. */
export function normalizeCustomDomain(input: string) {
  if (typeof input !== 'string' || input.length > 253 || !/^[a-zA-Z0-9.-]+$/.test(input))
    return fail('Invalid custom domain');
  const name = input.toLowerCase();
  const labels = name.split('.');
  const tld = labels.at(-1)!;
  if (
    labels.length < 2 ||
    !/[a-z]/.test(tld) ||
    labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
    ['localhost', 'local', 'internal', 'test', 'invalid'].includes(tld)
  )
    return fail('Invalid custom domain');
  return name;
}
