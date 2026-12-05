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

/** The host must supply verified, stable canonical account IDs (not submitted email or device IDs). */
export interface ReferralClaimRecords {
  get<T>(tenant: string, collection: string, id: string): Promise<T | undefined>;
  put<T extends { id: string }>(tenant: string, collection: string, record: T): Promise<void>;
}
export interface ReferralClaimStore extends ReferralClaimRecords {
  transaction<T>(tenant: string, run: (tx: ReferralClaimRecords) => Promise<T>): Promise<T>;
}
type Claim = { id: string; referrer: string; referred: string; at: number };
type Counter = { id: string; count: number };
export function createReferralClaims(store: ReferralClaimStore, limit: number, clock = Date.now) {
  integer(limit, 'referrer limit', 1, 10000);
  return async (tenant: string, input: { referrer: string; referred: string; expiresAt: number; consented: boolean }) => {
    for (const id of [tenant, input.referrer, input.referred])
      if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(id)) throw Error('Invalid canonical referral identity');
    return store.transaction(tenant, async tx => {
      const at = clock();
      const existing = await tx.get<Claim>(tenant, 'growth-referral-claims', input.referred);
      if (!referralEligible({ ...input, now: at, alreadyClaimed: Boolean(existing) }))
        throw Error('Referral not eligible');
      const count = (await tx.get<Counter>(tenant, 'growth-referral-counters', input.referrer))?.count ?? 0;
      if (count >= limit) throw Error('Referral redemption limit reached');
      const claim = { id: input.referred, referrer: input.referrer, referred: input.referred, at };
      await tx.put(tenant, 'growth-referral-claims', claim);
      await tx.put(tenant, 'growth-referral-counters', { id: input.referrer, count: count+1 });
      return claim;
    });
  };
}
