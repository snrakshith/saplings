import type { NativeOwner } from '../middleware/native-resource-policy.js';

/** Current accountable organization team is derived from the authoritative project
 * binding, not a resource's stored owner label or a locally registered team.
 * Missing or denied native data never falls back to a different team model.
 * This projection does not authorize writes or replace persisted resource references.
 */
export async function resourceAccountability(
  directory: { enabled: boolean; owner(project: string): Promise<NativeOwner | null> } | undefined,
  project: string,
) {
  if (!directory?.enabled) return undefined;
  const owner = await directory.owner(project);
  return owner
    ? { state: 'verified' as const, source: 'organization-project' as const, ...owner }
    : {
        state: 'unavailable' as const,
        source: 'organization-project' as const,
        projectId: project,
        team: null,
      };
}
