import type { BumpType } from '../../../shared/contracts.ts';

// Preserve the initial SAP preview's patch default. Explicit bumps use semver.
export function nextVersion(current?: string, bump: BumpType = 'patch'): string {
  if (!current) return '1.0.0';
  const [major, minor, patch] = current.split('.').map(Number);
  if (bump === 'major') return [major + 1, 0, 0].join('.');
  if (bump === 'minor') return [major, minor + 1, 0].join('.');
  return [major, minor, patch + 1].join('.');
}
