import type { Plan, Version, compatibility, dependencyGraph } from './core.mjs';
export type RuntimeRequirement = {
  path: string;
  node: string | null;
  pnpm: string | null;
  packageManager: string | null;
};
export type SnapshotEvidence = { sourceCommit: string | null; snapshotSha256: string };
export type ReviewEvidence = SnapshotEvidence & {
  schema: 'saplings-template-review-v1';
  profile: string;
  planSha256: string;
  runtime: RuntimeRequirement[];
  compatibility: ReturnType<typeof compatibility>;
  graph: ReturnType<typeof dependencyGraph>;
  reviewSha256: string;
};
export function runtimeRequirements(plan: Plan): RuntimeRequirement[];
export function snapshotEvidence(snapshot: unknown): SnapshotEvidence;
export function reviewEvidence(
  plan: Plan,
  profile: string,
  source: SnapshotEvidence,
  compatibility: ReviewEvidence['compatibility'],
  graph: ReviewEvidence['graph'],
): ReviewEvidence;
export function verifyReviewEvidence(
  plan: Plan,
  profile: string,
  evidence: unknown,
): ReviewEvidence;
export function eligibleReviewedVersion(entry: Version): boolean;
