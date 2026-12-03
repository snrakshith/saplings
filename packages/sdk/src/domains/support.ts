import { fail, integer } from '../runtime/primitives.js';

/** SLA elapsed-time calculation, not a business-hours or paused-clock policy. */
export function supportDeadline(openedAt: number, targetMs: number, now: number) {
  integer(openedAt, 'opened at');
  integer(targetMs, 'target milliseconds', 1);
  integer(now, 'now', openedAt);
  const dueAt = openedAt + targetMs;
  if (!Number.isSafeInteger(dueAt)) return fail('SLA deadline overflow');
  return { dueAt, overdue: now >= dueAt, remainingMs: Math.max(0, dueAt - now) };
}
