/** Bound a step index for controlled multistep forms. */
export function moveStep(current: number, count: number, direction: -1 | 1): number {
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    !Number.isSafeInteger(current) ||
    current < 0 ||
    current >= count
  )
    throw new Error('Invalid form step');
  return Math.max(0, Math.min(count - 1, current + direction));
}
