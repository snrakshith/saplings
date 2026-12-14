export type AssessmentStatus =
  'missing' | 'stale' | 'untrusted' | 'passed' | 'failed' | 'unknown' | 'excepted';
type Evidence = {
  id: string;
  observedAt: number;
  expiresAt: number;
  value: number;
  unavailable?: boolean;
  artifactDigest: string;
};
type Rule = {
  threshold: number;
  maxAgeMs: number;
  exception?: { expiresAt: number };
  control?: string;
};

/** Rows are ordered newest first by the repository. A timestamp collision between
 * distinct signed statements has no authoritative ordering: never pick by hash. */
export function selectScorecardObservation<T extends Pick<Evidence, 'id' | 'observedAt'>>(
  rows: readonly T[],
) {
  const first = rows[0];
  if (!first) return { evidence: null, ambiguous: false } as const;
  if (rows.some((row) => row.observedAt === first.observedAt && row.id !== first.id))
    return { evidence: null, ambiguous: true } as const;
  return { evidence: first, ambiguous: false } as const;
}

/** One conservative assessment used by advisory reports and their control map. */
export function assessScorecardEvidence(input: {
  rule: Rule;
  evidence: Evidence | null;
  ambiguous: boolean;
  now: number;
  from: number;
  throughExclusive?: number;
  trusted: boolean;
  direction: 'min' | 'max';
  releaseStatus?: 'passed' | 'failed' | 'unknown';
}): AssessmentStatus {
  const {
    rule,
    evidence: e,
    ambiguous,
    now,
    from,
    throughExclusive,
    trusted,
    direction,
    releaseStatus,
  } = input;
  let status: AssessmentStatus = ambiguous ? 'unknown' : 'missing';
  if (e) {
    if (e.observedAt < from || (throughExclusive !== undefined && e.observedAt >= throughExclusive))
      status = 'unknown';
    else if (!trusted) status = 'untrusted';
    else if (e.expiresAt <= now || now - e.observedAt > rule.maxAgeMs || e.observedAt > now)
      status = 'stale';
    else if (e.unavailable) status = 'unknown';
    else if (releaseStatus !== undefined) status = releaseStatus;
    else
      status = (direction === 'min' ? e.value >= rule.threshold : e.value <= rule.threshold)
        ? 'passed'
        : 'failed';
  }
  if (rule.exception) {
    if (rule.exception.expiresAt <= now) return 'failed';
    if (status === 'failed') return 'excepted';
  }
  return status;
}
export function scorecardStatus(
  rows: readonly { status: AssessmentStatus }[],
): 'passed' | 'failed' | 'unknown' {
  return rows.some((row) => row.status === 'failed')
    ? 'failed'
    : rows.length && rows.every((row) => row.status === 'passed')
      ? 'passed'
      : 'unknown';
}
export function scorecardControls(
  rows: readonly {
    rule: { control?: string };
    status: AssessmentStatus;
    evidence: Pick<Evidence, 'id' | 'artifactDigest'> | null;
  }[],
) {
  return rows.flatMap((row) =>
    row.rule.control
      ? [
          {
            control: row.rule.control,
            status: row.status,
            evidenceId: row.evidence?.id ?? null,
            artifactDigest: row.evidence?.artifactDigest ?? null,
          },
        ]
      : [],
  );
}
