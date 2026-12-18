import {
  boundedReport,
  createReportCache,
  createReportAdmission,
  enforceSmallGroups,
  reportBudget,
} from './report-policy.js';
import { campaignSchemas, cleanCampaignEvent, registerCampaignSchemas } from './campaigns.js';
import { createEngine } from './engine.js';
import {
  cleanProductEvent,
  createProductAnalytics,
  productSchemas,
  registerProductSchemas,
} from './product-analytics.js';
import { createExperiments } from './experiments.js';
import { funnel, retention, trends } from './reports.js';
import { paths, stickiness } from './behavior-reports.js';
import { advancedReport, normalizeAdvanced, isAdvanced } from './advanced-reports.js';
import type {
  Actor,
  Scope,
  Records,
  Cohort,
  ExperimentRecord,
  EventInput,
  Flag,
  MinerStore,
  SavedReport,
  Schema,
  Window,
} from './types.js';
import { createAnalyticsWorkspace } from './analytics-workspace.js';
import { createSubjectExplorer } from './subject-explorer.js';
import { collection, key, permission, reject, window } from './validation.js';

export { campaignSchemas, campaignReport, cleanCampaignEvent } from './campaigns.js';
export type { AnalyticsNotice } from './analytics-workspace.js';
export { MinerError } from './validation.js';
export type * from './types.js';
export { productSchemas, registerProductSchemas, cleanProductEvent } from './product-analytics.js';

export function createMiner(options: {
  store: MinerStore;
  schemas: Readonly<Record<string, Schema>>;
  retentionDays?: number;
  productAnalytics?: boolean;
  /** Explicitly public, bounded enum dimensions; unapproved values are never emitted. */
  reportBreakdowns?: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
  now?: () => number;
  /** Host policy; set to at least five for shared analytics deployments. */
  minimumReportSubjects?: number;
}) {
  const { store, retentionDays = 90, now = Date.now } = options;
  const schemas: Readonly<Record<string, Schema>> = options.productAnalytics
    ? registerCampaignSchemas(registerProductSchemas(options.schemas))
    : options.schemas;
  if (!Number.isSafeInteger(retentionDays) || retentionDays < 1 || retentionDays > 90)
    return reject('Choose a retention policy from 1 to 90 days.');
  const engine = createEngine(store, schemas, retentionDays, now);
  const minimum = options.minimumReportSubjects ?? 1;
  if (!Number.isSafeInteger(minimum) || minimum < 1 || minimum > 100)
    reject('Invalid report privacy threshold.');
  const cached = createReportCache(store, retentionDays, now);
  const admit = createReportAdmission();
  const dimensions = new Map<string, ReadonlySet<string>>();
  for (const [event, fields] of Object.entries(options.reportBreakdowns ?? {})) {
    for (const [field, values] of Object.entries(fields)) {
      if (
        !Object.hasOwn(schemas, event) ||
        !Object.hasOwn(schemas[event], field) ||
        schemas[event][field] !== 'string' ||
        !Array.isArray(values) ||
        !values.length ||
        values.length > 20 ||
        new Set(values).size !== values.length
      )
        reject('Invalid public report dimension.');
      values.forEach(key);
      dimensions.set(JSON.stringify([event, field]), new Set(values));
    }
  }
  if (options.productAnalytics) {
    for (const event of Object.keys(productSchemas))
      dimensions.set(
        JSON.stringify([event, 'channel']),
        new Set(['web', 'mobile', 'api', 'unknown']),
      );
  }
  function query(
    rows: Awaited<ReturnType<typeof engine.events>>,
    report: SavedReport,
    segmented = false,
    range?: Window,
  ) {
    if (segmented) enforceSmallGroups([new Set(rows.map((row) => row.subject)).size], minimum);
    if (isAdvanced(report))
      return advancedReport(
        rows,
        normalizeAdvanced(report, schemas, dimensions),
        minimum,
        range,
        now(),
        retentionDays,
      );
    switch (report.type) {
      case 'paths':
      case 'stickiness': {
        const event = key(report.event);
        if (!Object.hasOwn(schemas, event)) return reject('Event is not registered.');
        return report.type === 'paths'
          ? paths(rows, event, minimum)
          : stickiness(rows, event, minimum);
      }
      case 'trend': {
        if (report.property === undefined) {
          const selected = rows.filter((row) => row.name === report.event);
          if (segmented) {
            const days = new Map<string, Set<string>>();
            for (const row of selected) {
              const date = new Date(row.time).toISOString().slice(0, 10);
              const people = days.get(date) ?? new Set<string>();
              people.add(row.subject);
              days.set(date, people);
            }
            enforceSmallGroups(
              [...days.values()].map((people) => people.size),
              minimum,
            );
          }
          return trends(rows, report.event);
        }
        const allowed = dimensions.get(JSON.stringify([key(report.event), key(report.property)]));
        if (!allowed) return reject('Report breakdown is not an approved public dimension.', 403);
        const property = report.property;
        const projected = rows
          .filter((row) => row.name === report.event)
          .map((row) => {
            const value = row.properties[property];
            return {
              ...row,
              properties: {
                [property]: typeof value === 'string' && allowed.has(value) ? value : null,
              },
            };
          });
        const groups = new Map<string, Set<string>>();
        for (const row of projected) {
          const bucket = JSON.stringify(row.properties[property]);
          const people = groups.get(bucket) ?? new Set<string>();
          people.add(row.subject);
          groups.set(bucket, people);
        }
        // Suppress the entire breakdown, not just small cells: totals could reveal them.
        enforceSmallGroups(
          [...groups.values()].map((people) => people.size),
          minimum,
        );
        return trends(projected, report.event, property);
      }
      case 'funnel': {
        const result = funnel(rows, report.steps, report.withinMinutes);
        if (segmented || report.withinMinutes !== undefined)
          enforceSmallGroups(
            result.flatMap((step, n) => [step.users, n ? result[n - 1].users - step.users : 0]),
            minimum,
          );
        return result;
      }
      case 'retention': {
        const result = retention(rows, report.first, report.returning, report.days);
        if (segmented)
          enforceSmallGroups(
            [
              result.cohort,
              ...result.days.flatMap((row) => [row.users, result.cohort - row.users]),
            ],
            minimum,
          );
        return result;
      }
      default:
        return reject('Unknown report type.');
    }
  }
  const core = {
    track: (actor: Actor, input: EventInput) =>
      engine.track(
        actor,
        options.productAnalytics && Object.hasOwn(productSchemas, input.name)
          ? cleanProductEvent(input)
          : options.productAnalytics && Object.hasOwn(campaignSchemas, input.name)
            ? cleanCampaignEvent(input)
            : input,
      ),
    product: options.productAnalytics
      ? createProductAnalytics(store, engine, now, retentionDays, minimum)
      : undefined,
    identify: engine.identify,
    saveCohort: engine.saveCohort,
    // Trusted host lookup, usable inside a shared transaction.
    async hasCohort(scope: Scope, id: string, records: Pick<Records, 'get'> = store) {
      return Boolean(
        await records.get<Cohort>(scope.tenantId, collection(scope, 'cohorts'), key(id)),
      );
    },
    async isCohortMember(actor: Actor, id: string) {
      if (!actor.consent) return false;
      const subject = key(actor.subject);
      const aliases = await engine.canonicalSubjects(actor);
      return (await engine.cohortMembers(actor, id)).has(aliases.get(subject) ?? subject);
    },
    deleteSubject: engine.deleteSubject,
    purge: engine.purge,
    ...createExperiments(store, engine, schemas, now, minimum),
    async report(actor: Actor, range: Window, report: SavedReport, signal?: AbortSignal) {
      permission(actor, 'miner:read');
      window(range, retentionDays);
      query([], report);
      const budget = reportBudget(signal);
      // Cache only aggregate output with a validated report definition.
      const definition = isAdvanced(report)
        ? normalizeAdvanced(report, schemas, dimensions)
        : report.type === 'trend'
          ? [report.type, report.event, report.property ?? null]
          : report.type === 'funnel'
            ? [report.type, report.steps, report.withinMinutes ?? null]
            : report.type === 'retention'
              ? [report.type, report.first, report.returning, report.days]
              : [report.type, report.event];
      return admit(actor, () =>
        boundedReport(budget, () =>
          cached(actor, range, definition, budget, async () =>
            query(await engine.events(actor, range, budget), report, Boolean(range.cohort), range),
          ),
        ),
      );
    },
    async compareFunnel(
      actor: Actor,
      range: Window,
      steps: string[],
      segments: string[],
      signal?: AbortSignal,
      withinMinutes?: number,
    ) {
      const budget = reportBudget(signal);
      permission(actor, 'miner:read');
      return admit(actor, () =>
        boundedReport(budget, async () => {
          permission(actor, 'miner:read');
          window(range, retentionDays);
          if (
            !Array.isArray(segments) ||
            segments.length > 4 ||
            new Set(segments).size !== segments.length
          )
            return reject('Select at most four distinct cohorts.');
          segments.forEach(key);
          funnel([], steps, withinMinutes);
          const all = await engine.events(actor, { from: range.from, to: range.to }, budget);
          const baseline = funnel(all, steps, withinMinutes);
          if (withinMinutes !== undefined)
            enforceSmallGroups(
              baseline.flatMap((step, i) => [
                step.users,
                i ? baseline[i - 1].users - step.users : 0,
              ]),
              minimum,
            );
          const cohorts = [];
          for (const id of segments) {
            const members = await engine.cohortMembers(actor, id, range.to, budget);
            const selected = funnel(
              all.filter((row) => members.has(row.subject)),
              steps,
              withinMinutes,
            );
            enforceSmallGroups(
              selected.flatMap((step, n) => [
                step.users,
                baseline[n].users - step.users,
                n ? selected[n - 1].users - step.users : 0,
              ]),
              minimum,
            );
            cohorts.push({ id, steps: selected });
          }
          return { baseline, cohorts };
        }),
      );
    },
    async saveReport(actor: Actor, report: SavedReport) {
      permission(actor, 'miner:admin');
      key(report.id);
      query([], report);
      const definition = isAdvanced(report)
        ? normalizeAdvanced(report, schemas, dimensions)
        : report;
      await store.put(actor.tenantId, collection(actor, 'reports'), definition);
      return definition;
    },
    async inventory(actor: Actor) {
      permission(actor, 'miner:read');
      const list = <T>(name: string) => store.list<T>(actor.tenantId, collection(actor, name));
      const [reports, flags, experiments, cohorts] = await Promise.all([
        list<SavedReport>('reports'),
        list<Flag>('flags'),
        list<ExperimentRecord>('experiments'),
        list<Cohort>('cohorts'),
      ]);
      const publicDimensions = [...dimensions.entries()].map(([entry, values]) => {
        const [event, property] = JSON.parse(entry) as [string, string];
        return { event, property, values: [...values] };
      });
      return {
        events: Object.keys(schemas),
        reports,
        flags,
        experiments,
        cohorts,
        publicDimensions,
      };
    },
    async reports(actor: Actor) {
      permission(actor, 'miner:read');
      return store.list<SavedReport>(actor.tenantId, collection(actor, 'reports'));
    },
  };
  return {
    ...core,
    workspace: createAnalyticsWorkspace(store, core.report, now, retentionDays),
    inspectSubject: createSubjectExplorer(store, engine.events, dimensions, now, retentionDays),
  };
}
