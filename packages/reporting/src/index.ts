function integer(value: number, label: string, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    throw new Error('Invalid ' + label);
  return value;
}

/** Bounded UTC reporting interval with an exclusive end. */
export function reportingWindow(start: number, end: number, maxDays = 31) {
  integer(start, 'start');
  integer(end, 'end');
  integer(maxDays, 'maximum days', 1, 366);
  if (end <= start || end - start > maxDays * 86_400_000) throw Error('Invalid reporting window');
  return { start, end, includes: (time: number) => time >= start && time < end };
}
