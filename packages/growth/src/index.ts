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

export type CampaignState = 'draft' | 'running' | 'paused' | 'archived';
export type Campaign = { id: string; state: CampaignState; revision: number };

/** Pure transition policy; persist the result with compare-and-set in the caller's tenant transaction. */
export function transitionCampaign(campaign: Campaign, expectedRevision: number, next: CampaignState): Campaign {
  integer(expectedRevision, 'revision', 1);
  integer(campaign.revision, 'revision', 1, Number.MAX_SAFE_INTEGER - 1);
  if (campaign.revision !== expectedRevision) throw Error('Campaign changed');
  const allowed: Record<CampaignState, readonly CampaignState[]> = {
    draft: ['running', 'archived'],
    running: ['paused'],
    paused: ['running', 'archived'],
    archived: [],
  };
  if (!Object.hasOwn(allowed, campaign.state) || !allowed[campaign.state].includes(next))
    throw Error('Invalid campaign transition');
  return { ...campaign, state: next, revision: campaign.revision + 1 };
}

export type ReferralPolicy = {
  enabled: boolean;
  maxClaimsPerReferrer: number;
};

/** Use a transactionally read claim count; this function does not reserve a claim. */
export function referralPolicyEligible(
  policy: ReferralPolicy,
  input: Parameters<typeof referralEligible>[0] & { existingClaims: number },
) {
  if (typeof policy.enabled !== 'boolean') throw Error('Invalid referral policy');
  integer(policy.maxClaimsPerReferrer, 'claim limit', 1, 10000);
  integer(input.existingClaims, 'existing claims');
  const eligible = referralEligible(input);
  return policy.enabled && eligible && input.existingClaims < policy.maxClaimsPerReferrer;
}
