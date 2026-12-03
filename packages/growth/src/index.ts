function integer(value: number, label: string, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    throw new Error('Invalid ' + label);
  return value;
}

/** Pure referral eligibility; durable unique claims and credit posting remain caller-owned. */
export function referralEligible(input: {
  referrer: string;
  referred: string;
  expiresAt: number;
  now: number;
  alreadyClaimed: boolean;
  consented: boolean;
}) {
  for (const id of [input.referrer, input.referred]) {
    if (typeof id !== 'string' || !id.trim() || id.length > 200) throw Error('Invalid referral ID');
  }
  integer(input.expiresAt, 'expiry');
  integer(input.now, 'now');
  if (typeof input.alreadyClaimed !== 'boolean' || typeof input.consented !== 'boolean')
    throw Error('Invalid referral state');
  return (
    input.referrer !== input.referred &&
    input.now < input.expiresAt &&
    !input.alreadyClaimed &&
    input.consented
  );
}
