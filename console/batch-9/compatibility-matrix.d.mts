import type { Plan } from './core.mjs';
export type CompatibilityStatus =
  'matches' | 'incompatible' | 'review-required' | 'not-declared' | 'workspace';
export function checkRange(range: string | null | undefined, version: string): CompatibilityStatus;
export function checkPackageRange(range: string, version: string): CompatibilityStatus;
export function checkPackageManager(
  declaration: string | null | undefined,
  version: string,
): CompatibilityStatus;
export function capabilityProjection(
  plan: Plan,
): {
  name: string;
  kind: 'required' | 'optional' | 'development';
  requirements: { path: string; kind: 'required' | 'optional' | 'development'; range: string }[];
}[];
