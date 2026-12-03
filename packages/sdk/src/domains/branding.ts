import { domainToASCII } from 'node:url';
import { isIP } from 'node:net';
import { fail } from '../runtime/primitives.js';

/** Normalize custom domain input only. DNS ownership, uniqueness and TLS remain host obligations. */
export function normalizeCustomDomain(input: string) {
  if (
    typeof input !== 'string' ||
    input.length > 253 ||
    /[\s/:@?#\\]/.test(input) ||
    input.endsWith('.')
  )
    return fail('Invalid custom domain');
  const name = domainToASCII(input).toLowerCase();
  const labels = name.split('.');
  if (
    name.length > 253 ||
    labels.length < 2 ||
    isIP(name) ||
    labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
    ['localhost', 'local', 'internal', 'test', 'invalid'].includes(labels.at(-1)!)
  )
    return fail('Invalid custom domain');
  return name;
}
