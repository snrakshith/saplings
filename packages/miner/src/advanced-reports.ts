import { compileExpression } from './query-expression.js';
import { enforceSmallGroups } from './report-policy.js';
import type { AdvancedReport, Event, SavedReport, Schema, TrendSeries, Window } from './types.js';
import { day, key, reject } from './validation.js';

export function isAdvanced(report: SavedReport): report is AdvancedReport {
  return ['multi-trend', 'journey', 'retention-matrix', 'lifecycle'].includes(report.type);
}

export function normalizeAdvanced(
  report: AdvancedReport,
  schemas: Readonly<Record<string, Schema>>,
  dimensions: ReadonlyMap<string, ReadonlySet<string>>,
): AdvancedReport {
  const id = key(report.id);
  const event = (value: unknown) => {
    const name = key(value);
    if (!Object.hasOwn(schemas, name)) reject('Event is not registered.');
    return name;
  };
  const integer = (value: number, min: number, max: number) => {
    if (!Number.isSafeInteger(value) || value < min || value > max)
      return reject('Advanced report parameter is outside its supported range.');
    return value;
  };
  switch (report.type) {
    case 'multi-trend': {
      if (!Array.isArray(report.series) || report.series.length < 1 || report.series.length > 5)
        return reject('Select one to five trend series.');
      if (
        report.formula !== undefined &&
        (!['sum', 'difference', 'ratio'].includes(report.formula) || report.series.length !== 2)
      )
        return reject('A formula requires exactly two series and a supported operation.');
      if (report.expression !== undefined) {
        if (report.formula !== undefined)
          return reject('Choose a formula or an expression, not both.');
        compileExpression(report.expression, report.series.length);
      }
      const series: TrendSeries[] = report.series.map((item) => {
        if (!item || typeof item !== 'object' || !['events', 'subjects'].includes(item.measure))
          return reject('Invalid trend series.');
        const name = event(item.event);
        if (item.filters !== undefined && (!Array.isArray(item.filters) || item.filters.length > 4))
          return reject('Select at most four filters per series.');
        const seen = new Set<string>();
        const filters = (item.filters ?? []).map((filter) => {
          if (!filter || typeof filter !== 'object') return reject('Invalid trend filter.');
          const property = key(filter.property);
          const allowed = dimensions.get(JSON.stringify([name, property]));
          if (!allowed) return reject('Report filter is not an approved public dimension.', 403);
          if (
            seen.has(property) ||
            !Array.isArray(filter.values) ||
            !filter.values.length ||
            filter.values.length > 20 ||
            new Set(filter.values).size !== filter.values.length ||
            filter.values.some((value) => typeof value !== 'string' || !allowed.has(value))
          )
            return reject('Invalid public filter values.');
          seen.add(property);
          return { property, values: [...filter.values].sort() };
        });
        return { event: name, measure: item.measure, ...(filters.length ? { filters } : {}) };
      });
      return {
        id,
        type: report.type,
        series,
        ...(report.formula ? { formula: report.formula } : {}),
        ...(report.expression !== undefined ? { expression: report.expression } : {}),
      };
    }
    case 'journey':
      return {
        id,
        type: report.type,
        event: event(report.event),
        depth: integer(report.depth, 2, 5),
        withinMinutes: integer(report.withinMinutes, 1, 1440),
      };
    case 'retention-matrix':
      return {
        id,
        type: report.type,
        first: event(report.first),
        returning: event(report.returning),
        days: integer(report.days, 1, 30),
      };
    case 'lifecycle':
      if (report.interval !== 'day' && report.interval !== 'week')
        return reject('Invalid lifecycle interval.');
      return { id, type: report.type, event: event(report.event), interval: report.interval };
  }
}

const date = (time: number) => new Date(time).toISOString().slice(0, 10);
function completeRange(range: Window, now: number, retentionDays: number, interval = day) {
  // Weeks start Monday UTC; the epoch began on Thursday.
  const offset = interval === day ? 0 : 4 * day;
  const from =
    Math.ceil((Math.max(range.from, now - retentionDays * day) - offset) / interval) * interval +
    offset;
  const to = Math.floor((Math.min(range.to, now) - offset) / interval) * interval + offset;
  return { from, to: Math.max(from, to) };
}

function multiTrend(
  rows: Event[],
  report: Extract<AdvancedReport, { type: 'multi-trend' }>,
  minimum: number,
  range: Window,
  now: number,
  retentionDays: number,
) {
  const observed = completeRange(range, now, retentionDays);
  const daily = new Map<number, Event[]>();
  for (const row of rows) {
    if (row.time < observed.from || row.time >= observed.to) continue;
    const bucket = Math.floor(row.time / day) * day;
    const items = daily.get(bucket) ?? [];
    items.push(row);
    daily.set(bucket, items);
  }
  const formula = report.formula;
  const expression =
    report.expression === undefined
      ? undefined
      : compileExpression(report.expression, report.series.length);
  const points = [];
  for (let time = observed.from; time < observed.to; time += day) {
    const items = daily.get(time) ?? [];
    const values = report.series.map((series) => {
      const candidates = items.filter((item) => item.name === series.event);
      const matched = candidates.filter((item) =>
        (series.filters ?? []).every(
          (filter) =>
            typeof item.properties[filter.property] === 'string' &&
            filter.values.includes(item.properties[filter.property] as string),
        ),
      );
      const people = new Set(matched.map((item) => item.subject));
      const excluded = new Set(
        candidates.filter((item) => !people.has(item.subject)).map((item) => item.subject),
      );
      // Mixed matching/nonmatching activity from one subject still belongs to the
      // excluded-event population: protect both contributions, not just disjoint users.
      const rejected = new Set(
        candidates
          .filter(
            (item) =>
              !(series.filters ?? []).every(
                (filter) =>
                  typeof item.properties[filter.property] === 'string' &&
                  filter.values.includes(item.properties[filter.property] as string),
              ),
          )
          .map((item) => item.subject),
      );
      enforceSmallGroups([people.size, excluded.size, rejected.size], minimum);
      return series.measure === 'events' ? matched.length : people.size;
    });
    const [a, b] = values;
    const computed = expression
      ? expression(values)
      : formula === 'sum'
        ? a + b
        : formula === 'difference'
          ? a - b
          : formula === 'ratio'
            ? b
              ? a / b
              : null
            : null;
    points.push({ date: date(time), values, formula: computed });
  }
  return {
    series: report.series,
    formula: formula ?? null,
    ...(report.expression !== undefined ? { expression: report.expression } : {}),
    points,
    observed,
  };
}

function journey(
  rows: Event[],
  report: Extract<AdvancedReport, { type: 'journey' }>,
  minimum: number,
) {
  const subjects = new Map<string, { start: number; steps: string[] }>();
  for (const row of rows) {
    const existing = subjects.get(row.subject);
    if (existing) {
      if (
        existing.steps.length < report.depth &&
        row.time - existing.start <= report.withinMinutes * 60_000
      )
        existing.steps.push(row.name);
    } else if (row.name === report.event) {
      subjects.set(row.subject, { start: row.time, steps: [row.name] });
    }
  }
  const groups = new Map<string, { steps: string[]; users: number }>();
  for (const { steps } of subjects.values()) {
    const token = JSON.stringify(steps);
    const group = groups.get(token);
    if (group) group.users++;
    else groups.set(token, { steps, users: 1 });
  }
  enforceSmallGroups(
    [
      subjects.size,
      ...[...groups.values()].flatMap((group) => [group.users, subjects.size - group.users]),
    ],
    minimum,
  );
  const ranked = [...groups.values()].sort(
    (a, b) => b.users - a.users || JSON.stringify(a.steps).localeCompare(JSON.stringify(b.steps)),
  );
  return {
    anchor: report.event,
    depth: report.depth,
    withinMinutes: report.withinMinutes,
    subjects: subjects.size,
    paths: ranked.slice(0, 30),
    truncated: ranked.length > 30,
  };
}

function retentionMatrix(
  rows: Event[],
  report: Extract<AdvancedReport, { type: 'retention-matrix' }>,
  minimum: number,
  range: Window,
  now: number,
  retentionDays: number,
) {
  const observed = completeRange(range, now, retentionDays);
  const first = new Map<string, number>();
  const cohorts = new Map<number, { size: number; returned: Set<string>[] }>();
  for (const row of rows) {
    if (row.time < observed.from || row.time >= observed.to) continue;
    const date = Math.floor(row.time / day) * day;
    const started = first.get(row.subject);
    if (started === undefined) {
      if (row.name !== report.first) continue;
      first.set(row.subject, date);
      const cohort = cohorts.get(date) ?? {
        size: 0,
        returned: Array.from({ length: report.days + 1 }, () => new Set<string>()),
      };
      cohort.size++;
      cohorts.set(date, cohort);
      continue; // The initial event itself never counts as a return.
    }
    if (row.name === report.returning)
      cohorts.get(started)!.returned[(date - started) / day]?.add(row.subject);
  }
  const matrix = [...cohorts]
    .sort(([a], [b]) => a - b)
    .map(([start, cohort]) => {
      enforceSmallGroups([cohort.size], minimum);
      const cells = cohort.returned.map((users, index) => {
        if (start + (index + 1) * day > observed.to) return { day: index, users: null, rate: null };
        enforceSmallGroups([users.size, cohort.size - users.size], minimum);
        return { day: index, users: users.size, rate: users.size / cohort.size };
      });
      return { date: date(start), subjects: cohort.size, cells };
    });
  return { days: report.days, matrix, observed };
}

function lifecycle(
  rows: Event[],
  report: Extract<AdvancedReport, { type: 'lifecycle' }>,
  minimum: number,
  range: Window,
  now: number,
  retentionDays: number,
) {
  const interval = report.interval === 'week' ? 7 * day : day;
  const observed = completeRange(range, now, retentionDays, interval);
  const buckets = new Map<number, Set<string>>();
  for (const row of rows) {
    if (row.name !== report.event || row.time < observed.from || row.time >= observed.to) continue;
    const start = observed.from + Math.floor((row.time - observed.from) / interval) * interval;
    const people = buckets.get(start) ?? new Set<string>();
    people.add(row.subject);
    buckets.set(start, people);
  }
  const seen = new Set<string>();
  let previous = new Set<string>();
  const points = [];
  for (let start = observed.from; start < observed.to; start += interval) {
    const current = buckets.get(start) ?? new Set<string>();
    let newToWindow = 0,
      returning = 0,
      resurrected = 0,
      dormant = 0;
    for (const subject of current) {
      if (previous.has(subject)) returning++;
      else if (seen.has(subject)) resurrected++;
      else newToWindow++;
      seen.add(subject);
    }
    for (const subject of previous) if (!current.has(subject)) dormant++;
    enforceSmallGroups(
      [current.size, previous.size, newToWindow, returning, resurrected, dormant],
      minimum,
    );
    points.push({
      date: date(start),
      active: current.size,
      newToWindow,
      returning,
      resurrected,
      dormant,
    });
    previous = current;
  }
  return { event: report.event, interval: report.interval, points, observed };
}

export function advancedReport(
  rows: Event[],
  report: AdvancedReport,
  minimum: number,
  range: Window | undefined,
  now: number,
  retentionDays: number,
) {
  // The existing API validates definitions without reading data. Execution always
  // supplies the actual window. An empty validation window produces no output.
  const actual = range ?? { from: now, to: now };
  switch (report.type) {
    case 'multi-trend':
      return multiTrend(rows, report, minimum, actual, now, retentionDays);
    case 'journey':
      return journey(rows, report, minimum);
    case 'retention-matrix':
      return retentionMatrix(rows, report, minimum, actual, now, retentionDays);
    case 'lifecycle':
      return lifecycle(rows, report, minimum, actual, now, retentionDays);
  }
}
