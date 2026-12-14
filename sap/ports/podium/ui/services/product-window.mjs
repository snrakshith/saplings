const day = 86400000;
export function utcWindow(start, end, now = Date.now(), maximumDays = 90) {
  const parse = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error('Select a UTC date.');
    const ms = Date.parse(value + 'T00:00:00.000Z');
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value)
      throw Error('Invalid UTC date.');
    return ms;
  };
  const from = parse(start),
    through = parse(end);
  const to = through + day;
  if (from > through || to > now || from < now - maximumDays * day || to - from > maximumDays * day)
    throw Error('Select completed UTC days within retained history (maximum 90 days).');
  return { from, to };
}
