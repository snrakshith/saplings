import type { NativeOwner } from '../middleware/native-resource-policy.js';
import type { ConsoleStore } from '../store.js';

type Report = ReturnType<ConsoleStore['scorecards']['report']>;

/** Attribute project evidence to the current accountable team, never invent historical ownership. */
export function teamScorecardSummary(
  owner: NativeOwner,
  inventory: { active: number; archived: number },
  report: Report,
) {
  const counts = {
    passed: 0,
    failed: 0,
    unknown: 0,
    stale: 0,
    missing: 0,
    untrusted: 0,
    excepted: 0,
  };
  for (const row of report.rows) {
    const status = row.status;
    if (Object.hasOwn(counts, status)) counts[status as keyof typeof counts]++;
    else counts.unknown++;
  }
  return {
    organizationId: owner.organizationId,
    projectId: owner.projectId,
    team: owner.team,
    ownershipRevision: owner.revision,
    attribution: 'current-project-owner' as const,
    environment: report.environment,
    commit: report.commit,
    generatedAt: report.generatedAt,
    status: report.status,
    policyRevision: report.policy?.revision ?? null,
    inventory,
    counts,
    observations: report.rows.map((row) => ({
      metric: row.rule.metric,
      context: row.rule.context,
      status: row.status,
      observedAt: row.evidence?.observedAt ?? null,
      expiresAt: row.evidence?.expiresAt ?? null,
      artifactDigest: row.evidence?.artifactDigest ?? null,
    })),
    advisoryOnly: true as const,
  };
}
