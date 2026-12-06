import type { DomainId, TenantSetup } from '../onboarding.js';

export type Dashboard = 'Miner' | 'Operations' | 'Environment platform' | 'Adapters';
export type Stage = 'Setup needed' | 'Draft saved' | 'Configured' | 'Verified' | 'Operational';
export const dashboard: Record<DomainId, Dashboard> = {
  flags: 'Miner',
  analytics: 'Miner',
  workspace: 'Environment platform',
  storage: 'Operations',
  payments: 'Operations',
  billing: 'Operations',
  notifications: 'Operations',
  workflows: 'Operations',
  audit: 'Operations',
  governance: 'Operations',
  operations: 'Operations',
};
export type MinerEvidence = {
  flags: { id: string; enabled: boolean; rollout: number }[];
  events: string[];
};
export type Evidence = { stage: Stage; detail: string; drift?: boolean };

/** Only evidence for the selected domain can advance its status. A connection or
 * another domain's healthy adapter is not proof of an operational capability. */
export function readiness(
  id: DomainId,
  drafts: TenantSetup,
  inventory?: MinerEvidence,
): Evidence {
  const draft = drafts[id];
  if (!draft) return { stage: 'Setup needed', detail: 'No saved setup draft.' };
  if (id === 'flags' && inventory) {
    const flag = inventory.flags.find((item) => item.id === draft.values.flag);
    if (!flag)
      return { stage: 'Draft saved', detail: 'Flag key absent from Miner inventory.', drift: true };
    const drift = flag.enabled !== draft.values.enabled || flag.rollout !== draft.values.rollout;
    return {
      stage: drift ? 'Configured' : 'Verified',
      detail: drift ? 'Miner flag enabled/rollout differs from the draft.' : 'Miner flag enabled/rollout matches the draft; SDK flag targeting is not verified.',
      drift,
    };
  }
  if (id === 'analytics' && inventory?.events.includes(String(draft.values.event)))
    return {
      stage: 'Configured',
      detail: 'The runtime event schema is registered; event delivery has not been verified.',
    };
  return { stage: 'Draft saved', detail: 'Runtime configuration has not been verified.' };
}

export function adapterStage(detail: {
  latest: number;
  active: number | null;
  health: string;
  observation: { mode: string; revision: number; status: string } | null;
}): Stage {
  if (!detail.latest) return 'Setup needed';
  if (detail.active === null) return 'Draft saved';
  return detail.health === 'healthy' &&
    detail.observation?.mode === 'live' &&
    detail.observation.revision === detail.active &&
    detail.observation.status === 'healthy'
    ? 'Verified'
    : 'Configured';
}
