import { randomBytes } from 'node:crypto';
import { resolveTxt } from 'node:dns/promises';
import { domainChallenge } from './website-plan.js';

/** Generate a DNS TXT proof token. Persist it in a scope-owned domain record before verification. */
export function newDomainChallenge(domain: string) {
  const token = randomBytes(32).toString('hex');
  return { token, ...domainChallenge(domain,token) };
}
/** DNS ownership check only. It does not create DNS records, route traffic or issue TLS certificates. */
export async function verifyDomainOwnership(domain: string, token: string, lookup: typeof resolveTxt = resolveTxt) {
  const challenge = domainChallenge(domain,token);
  try {
    const records = await lookup(challenge.name);
    return records.some(chunks => chunks.join('') === challenge.value);
  } catch { return false; }
}
