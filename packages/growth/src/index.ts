import { createHash } from 'node:crypto';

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
export function transitionCampaign(
  campaign: Campaign,
  expectedRevision: number,
  next: CampaignState,
): Campaign {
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

export class GrowthError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
type GrowthActor = {
  tenantId: string;
  projectId: string;
  environment: 'development' | 'staging' | 'production';
  subject: string;
  consent: boolean;
  permissions?: readonly string[];
};
interface GrowthRecords {
  get<T>(tenant: string, collection: string, id: string): Promise<T | undefined>;
  put<T extends { id: string }>(tenant: string, collection: string, row: T): Promise<void>;
  list<T>(tenant: string, collection: string): Promise<T[]>;
}
interface GrowthStore extends GrowthRecords {
  transaction<T>(tenant: string, work: (tx: GrowthRecords) => Promise<T>): Promise<T>;
}
type ManagedCampaign = Campaign & { name: string; updatedAt: string };
type ManagedPolicy = ReferralPolicy & { id: string; revision: number; expiresAt: number };
type Claim = { id: string; referrerHash: string; campaign: string; claimedAt: string };
const invalid = (message: string, status = 400): never => {
  throw new GrowthError(message, status);
};
function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value))
    return invalid('Invalid growth identifier.');
  return value;
}
function revision(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value >= Number.MAX_SAFE_INTEGER
  )
    return invalid('Invalid growth revision.');
  return value;
}
function section(actor: GrowthActor, kind: string) {
  identifier(actor.tenantId);
  identifier(actor.projectId);
  if (!['development', 'staging', 'production'].includes(actor.environment))
    return invalid('Invalid growth scope.');
  return 'growth:' + kind + ':' + JSON.stringify([actor.projectId, actor.environment]);
}
function authorize(actor: GrowthActor, write = false) {
  if (
    !identifier(actor.subject).startsWith('u:') ||
    !actor.permissions?.includes('miner:read') ||
    (write && !actor.permissions.includes('miner:admin'))
  )
    return invalid('Growth permission denied.', 403);
}
const digest = (...parts: string[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');

/** Transactional growth management. Host must verify identity, tenant, consent and referral provenance. */
export function createGrowthManagement(store: GrowthStore, clock = Date.now) {
  const campaign = async (actor: GrowthActor, id: unknown, tx: GrowthRecords = store) => {
    const row = await tx.get<ManagedCampaign>(
      actor.tenantId,
      section(actor, 'campaigns'),
      identifier(id),
    );
    if (!row) return invalid('Campaign not found.', 404);
    return row;
  };
  const timestamp = () => new Date(clock()).toISOString();
  return {
    async list(actor: GrowthActor) {
      authorize(actor);
      const rows = await store.list<ManagedCampaign>(actor.tenantId, section(actor, 'campaigns'));
      if (rows.length > 200) return invalid('Campaign inventory exceeds limit.', 413);
      return Promise.all(
        rows
          .sort((a, b) => a.id.localeCompare(b.id))
          .map(async (row) => ({
            ...row,
            referral:
              (await store.get<ManagedPolicy>(
                actor.tenantId,
                section(actor, 'policies'),
                row.id,
              )) ?? null,
          })),
      );
    },
    async create(actor: GrowthActor, id: unknown, name: unknown) {
      authorize(actor, true);
      const key = identifier(id);
      if (
        typeof name !== 'string' ||
        !name.trim() ||
        name.length > 100 ||
        /[\x00-\x1f\x7f]/.test(name)
      )
        return invalid('Invalid campaign name.');
      const normalized = name.trim();
      const collection = section(actor, 'campaigns');
      return store.transaction(actor.tenantId, async (tx) => {
        if (await tx.get(actor.tenantId, collection, key)) return invalid('Campaign exists.', 409);
        if ((await tx.list(actor.tenantId, collection)).length >= 200)
          return invalid('Campaign limit reached.', 429);
        const row: ManagedCampaign = {
          id: key,
          name: normalized,
          state: 'draft',
          revision: 1,
          updatedAt: timestamp(),
        };
        await tx.put(actor.tenantId, collection, row);
        return row;
      });
    },
    async transition(actor: GrowthActor, id: unknown, expected: unknown, state: unknown) {
      authorize(actor, true);
      const version = revision(expected);
      if (typeof state !== 'string' || !['running', 'paused', 'archived'].includes(state))
        return invalid('Invalid campaign state.');
      return store.transaction(actor.tenantId, async (tx) => {
        const old = await campaign(actor, id, tx);
        let updated: Campaign;
        try {
          updated = transitionCampaign(old, version, state as CampaignState);
        } catch {
          return invalid('Campaign changed or transition denied.', 409);
        }
        const row = { ...old, ...updated, updatedAt: timestamp() };
        await tx.put(actor.tenantId, section(actor, 'campaigns'), row);
        return row;
      });
    },
    async setReferralPolicy(actor: GrowthActor, id: unknown, expected: unknown, input: unknown) {
      authorize(actor, true);
      const version = revision(expected);
      if (!input || typeof input !== 'object' || Array.isArray(input))
        return invalid('Invalid referral policy.');
      const data = input as Record<string, unknown>;
      const { enabled, maxClaimsPerReferrer, expiresAt } = data;
      if (
        Object.keys(data).length !== 3 ||
        typeof enabled !== 'boolean' ||
        typeof maxClaimsPerReferrer !== 'number' ||
        !Number.isSafeInteger(maxClaimsPerReferrer) ||
        maxClaimsPerReferrer < 1 ||
        maxClaimsPerReferrer > 10000 ||
        typeof expiresAt !== 'number' ||
        !Number.isSafeInteger(expiresAt) ||
        expiresAt < 0 ||
        expiresAt > 8.64e15 ||
        (enabled && expiresAt <= clock())
      )
        return invalid('Invalid referral policy.');
      return store.transaction(actor.tenantId, async (tx) => {
        const row = await campaign(actor, id, tx);
        if (row.state === 'archived') return invalid('Archived campaign is immutable.', 409);
        const name = section(actor, 'policies');
        const previous = await tx.get<ManagedPolicy>(actor.tenantId, name, row.id);
        if ((previous?.revision ?? 0) !== version) return invalid('Referral policy changed.', 409);
        const policy: ManagedPolicy = {
          id: row.id,
          enabled,
          maxClaimsPerReferrer,
          expiresAt,
          revision: version + 1,
        };
        await tx.put(actor.tenantId, name, policy);
        return policy;
      });
    },
    /** Only trusted application code calls this after authenticating the referral. No client claim endpoint. */
    async reserveClaim(actor: GrowthActor, id: unknown, verifiedReferrer: string) {
      const referred = identifier(actor.subject);
      const referrer = identifier(verifiedReferrer);
      if (!referred.startsWith('u:') || !referrer.startsWith('u:') || !actor.consent)
        return invalid('Verified identities and consent required.', 403);
      return store.transaction(actor.tenantId, async (tx) => {
        const row = await campaign(actor, id, tx);
        if (row.state !== 'running') return invalid('Campaign is not running.', 409);
        const policy = await tx.get<ManagedPolicy>(
          actor.tenantId,
          section(actor, 'policies'),
          row.id,
        );
        if (!policy) return invalid('Referral policy is missing.', 409);
        const claims = section(actor, 'claims');
        const claimId = digest(row.id, referred);
        const referrerHash = digest(row.id, referrer);
        const previous = await tx.get<Claim>(actor.tenantId, claims, claimId);
        if (previous) {
          if (previous.referrerHash !== referrerHash)
            return invalid('Referral already reserved.', 409);
          return { id: previous.id, duplicate: true };
        }
        const counters = section(actor, 'claim-counts');
        const count = await tx.get<{ id: string; count: number }>(
          actor.tenantId,
          counters,
          referrerHash,
        );
        const existingClaims = count?.count ?? 0;
        if (
          !referralPolicyEligible(policy, {
            referrer,
            referred,
            expiresAt: policy.expiresAt,
            now: clock(),
            alreadyClaimed: false,
            consented: actor.consent,
            existingClaims,
          })
        )
          return invalid('Referral is not eligible.', 409);
        await tx.put(actor.tenantId, claims, {
          id: claimId,
          referrerHash,
          campaign: row.id,
          claimedAt: timestamp(),
        });
        await tx.put(actor.tenantId, counters, { id: referrerHash, count: existingClaims + 1 });
        return { id: claimId, duplicate: false };
      });
    },
  };
}

/** The host must supply verified, stable canonical account IDs (not submitted email or device IDs). */
export interface ReferralClaimRecords {
  get<T>(tenant: string, collection: string, id: string): Promise<T | undefined>;
  put<T extends { id: string }>(tenant: string, collection: string, record: T): Promise<void>;
}
export interface ReferralClaimStore extends ReferralClaimRecords {
  transaction<T>(tenant: string, run: (tx: ReferralClaimRecords) => Promise<T>): Promise<T>;
}
type CanonicalReferralClaim = { id: string; referrer: string; referred: string; at: number };
type Counter = { id: string; count: number };
export function createReferralClaims(store: ReferralClaimStore, limit: number, clock = Date.now) {
  integer(limit, 'referrer limit', 1, 10000);
  return async (
    tenant: string,
    input: { referrer: string; referred: string; expiresAt: number; consented: boolean },
  ) => {
    for (const id of [tenant, input.referrer, input.referred])
      if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(id))
        throw Error('Invalid canonical referral identity');
    return store.transaction(tenant, async (tx) => {
      const at = clock();
      const existing = await tx.get<CanonicalReferralClaim>(
        tenant,
        'growth-referral-claims',
        input.referred,
      );
      if (!referralEligible({ ...input, now: at, alreadyClaimed: Boolean(existing) }))
        throw Error('Referral not eligible');
      const count =
        (await tx.get<Counter>(tenant, 'growth-referral-counters', input.referrer))?.count ?? 0;
      if (count >= limit) throw Error('Referral redemption limit reached');
      const claim = { id: input.referred, referrer: input.referrer, referred: input.referred, at };
      await tx.put(tenant, 'growth-referral-claims', claim);
      await tx.put(tenant, 'growth-referral-counters', { id: input.referrer, count: count + 1 });
      return claim;
    });
  };
}
