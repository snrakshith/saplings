import { fail, integer, text } from '../runtime/primitives.js';

/** Pure referral eligibility; durable unique claims and credit posting remain caller-owned. */
export function referralEligible(input: {
  referrer: string;
  referred: string;
  expiresAt: number;
  now: number;
  alreadyClaimed: boolean;
  consented: boolean;
}) {
  text(input.referrer, 'referrer', 200);
  text(input.referred, 'referred', 200);
  integer(input.expiresAt, 'expiry');
  integer(input.now, 'now');
  if (typeof input.alreadyClaimed !== 'boolean' || typeof input.consented !== 'boolean')
    return fail('Invalid referral state');
  return (
    input.referrer !== input.referred &&
    input.now < input.expiresAt &&
    !input.alreadyClaimed &&
    input.consented
  );
}
