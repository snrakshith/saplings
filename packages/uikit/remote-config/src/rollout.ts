export interface RolloutPolicy {
  enabled: boolean;
  percentage: number;
  minimumVersion: string;
}

function version(value: string) {
  if (typeof value !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value))
    throw new Error('Invalid release version');
  return value.split('.').map(Number);
}

export function releaseSupported(current: string, minimum: string) {
  const a = version(current);
  const b = version(minimum);
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index] > b[index];
  }
  return true;
}

/** Deterministic, non-security feature cohort. Server authorization must remain independent. */
export function evaluateRollout(policy: RolloutPolicy, current: string, subject: string) {
  if (
    typeof policy.enabled !== 'boolean' ||
    !Number.isSafeInteger(policy.percentage) ||
    policy.percentage < 0 ||
    policy.percentage > 100 ||
    typeof subject !== 'string' ||
    !subject ||
    subject.length > 200
  )
    throw new Error('Invalid rollout policy');
  if (!policy.enabled || !releaseSupported(current, policy.minimumVersion)) return false;
  let hash = 2166136261;
  for (const char of subject) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) % 100 < policy.percentage;
}
