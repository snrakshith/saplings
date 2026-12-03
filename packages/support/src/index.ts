function integer(value: number, label: string, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    throw new Error('Invalid ' + label);
  return value;
}

/** SLA elapsed-time calculation, not a business-hours or paused-clock policy. */
export function supportDeadline(openedAt: number, targetMs: number, now: number) {
  integer(openedAt, 'opened at');
  integer(targetMs, 'target milliseconds', 1);
  integer(now, 'now', openedAt);
  const dueAt = openedAt + targetMs;
  if (!Number.isSafeInteger(dueAt)) throw Error('SLA deadline overflow');
  return { dueAt, overdue: now >= dueAt, remainingMs: Math.max(0, dueAt - now) };
}
