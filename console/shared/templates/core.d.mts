import type { ReviewEvidence } from './review-evidence.mjs';
export interface Plan {
  files: { path: string; content: string }[];
  commands: string[];
  notes: string[];
}
export interface Template {
  id: string;
  category: boolean;
  description: string;
  tags: string[];
  references: string[];
  foundations: string[];
  requiredPackages?: { name: string; version: string }[];
}
export interface Package {
  name: string;
  version: string;
  dependencies: Record<string, string>;
}
export interface Actor {
  id: string;
  role: string;
}
export interface VersionInput {
  id: string;
  version: string;
  digest: string;
  plan: Plan;
  evidence?: ReviewEvidence;
}
export interface Version extends VersionInput {
  state: 'draft' | 'approved' | 'deprecated' | 'retired';
  revision: number;
  createdBy: string;
  createdAt: number;
  approvedBy?: string;
  approvedAt?: number;
  approvedReviewSha256?: string;
  guidance?: string;
  successor?: string | null;
  deprecatedAt?: number;
  retiredAt?: number;
}
export function schemaForTemplate(
  template: Template,
): Record<
  string,
  { type: string; required?: boolean; pattern?: string; maxLength?: number; options?: string[] }
>;
export function generationRequest(
  template: Template,
  input: unknown,
): { tool: string; arguments: Record<string, unknown> };
export function searchTemplates(templates: Template[], query?: string, tags?: string[]): Template[];
export function documentation(plan: Plan): { path: string; content: string; truncated: boolean }[];
export function packageRequirements(plan: Plan): { name: string; ranges: string[] }[];
export function compatibility(
  plan: Plan,
  packages: Package[],
): { name: string; ranges: string[]; installed: string | null; status: string }[];
export function dependencyGraph(
  plan: Plan,
  packages: Package[],
): {
  roots: string[];
  nodes: { name: string; version: string | null }[];
  edges: { from: string; to: string; range: string }[];
};
export function registerVersion(
  existing: Version[],
  entry: VersionInput,
  actor: Actor,
  now: number,
): Version;
export function transitionVersion(
  entry: Version,
  action: string,
  actor: Actor,
  revision: number,
  now: number,
  details?: unknown,
): Version;
export function migrationGuidance(
  from: Version,
  to: Version,
): {
  guidance: string;
  packages: { name: string; from: string | null; to: string | null }[];
  files: { path: string; change: string }[];
};
export function telemetryEvent(
  id: string,
  version: string,
  action: string,
): { id: string; version: string; action: string };
export function createMutationGate(options?: {
  now?: () => number;
  ttl?: number;
  maxPending?: number;
}): {
  issue(id: string, principal: string, operation: string, digest: string): string;
  consume(id: string, principal: string, operation: string, digest: string): true;
};
export function createOperationBudget(options?: {
  maxOperations?: number;
  maxConcurrent?: number;
  now?: () => number;
  durationMs?: number;
}): {
  run<T>(operation: (signal?: AbortSignal) => T | Promise<T>, signal?: AbortSignal): Promise<T>;
  status(): { used: number; active: number; remaining: number; deadline: number };
};
export function untrustedPreview(plan: Plan): Plan & { kind: 'untrusted-template-data' };
