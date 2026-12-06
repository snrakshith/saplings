type Head = {
  commit: string;
  release: string;
  revision: number;
  digest: string;
  repositoryId: string;
  ref: string;
};
type Evidence = {
  id: string;
  commit: string;
  observedAt: number;
  expiresAt: number;
  unavailable?: boolean;
  details?: Record<string, unknown>;
};
type Row<E extends Evidence> = { rule: { metric: string; maxAgeMs: number }; evidence: E | null };
export function matchesRelease(e: Evidence, head: Head) {
  return (
    e.commit === head.commit &&
    e.details?.release === head.release &&
    e.details?.revision === head.revision &&
    e.details?.digest === head.digest &&
    e.details?.repositoryId === head.repositoryId &&
    e.details?.ref === head.ref
  );
}
/** Always list the canonical gates. Evidence must belong to the exact current
 * release and remain trusted and fresh; a failed observation wins over success. */
export function projectReleaseChecklist<E extends Evidence>(
  required: readonly string[],
  rows: readonly Row<E>[],
  head: Head | undefined,
  now: number,
  trusted: (e: E) => boolean,
) {
  const applicable = head
    ? rows.filter((row) => {
        const e = row.evidence;
        return (
          row.rule.metric === 'release.gates' &&
          e &&
          !e.unavailable &&
          trusted(e) &&
          e.observedAt <= now &&
          e.expiresAt > now &&
          now - e.observedAt <= row.rule.maxAgeMs &&
          matchesRelease(e, head)
        );
      })
    : [];
  const requiredGates = required.map((id) => {
    const observations = applicable.flatMap((row) => {
      const entries = row.evidence?.details?.gates;
      return Array.isArray(entries)
        ? entries
            .filter((g) => g && g.id === id && ['passed', 'failed', 'unknown'].includes(g.status))
            .map((g) => ({
              status: g.status,
              evidenceDigest: g.evidenceDigest,
              observationId: row.evidence!.id,
            }))
        : [];
    });
    return {
      id,
      status: observations.some((g) => g.status === 'failed')
        ? 'reported-failed'
        : observations.length && observations.every((g) => g.status === 'passed')
          ? 'reported-passed'
          : 'unknown',
      observations,
    };
  });
  return {
    requiredGates,
    requiredGateStatus: requiredGates.some((g) => g.status === 'reported-failed')
      ? 'failed'
      : requiredGates.length && requiredGates.every((g) => g.status === 'reported-passed')
        ? 'reported-complete'
        : 'unknown',
  };
}
