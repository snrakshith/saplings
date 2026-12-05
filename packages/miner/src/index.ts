import { createEngine } from './engine.js';
import { cleanProductEvent, createProductAnalytics, productSchemas, registerProductSchemas } from './product-analytics.js';
import { createExperiments } from './experiments.js';
import { funnel, retention, trends } from './reports.js';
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
import { collection, key, permission, reject } from './validation.js';

export { MinerError } from './validation.js';
export type * from './types.js';
export { productSchemas, registerProductSchemas, cleanProductEvent } from './product-analytics.js';

export function createMiner(options: {
  store: MinerStore;
  schemas: Readonly<Record<string, Schema>>;
  retentionDays?: number;
  productAnalytics?: boolean;
  now?: () => number;
}) {
  const { store, retentionDays = 90, now = Date.now } = options;
  const schemas = options.productAnalytics ? registerProductSchemas(options.schemas) : options.schemas;
  if (!Number.isSafeInteger(retentionDays) || retentionDays < 1 || retentionDays > 90)
    return reject('Choose a retention policy from 1 to 90 days.');
  const engine = createEngine(store, schemas, retentionDays, now);
  function query(rows: Awaited<ReturnType<typeof engine.events>>, report: SavedReport) {
    switch (report.type) {
      case 'trend':
        return trends(rows, report.event, report.property);
      case 'funnel':
        return funnel(rows, report.steps);
      case 'retention':
        return retention(rows, report.first, report.returning, report.days);
      default:
        return reject('Unknown report type.');
    }
  }
  return {
    track: (actor: Actor, input: EventInput) => engine.track(actor, options.productAnalytics && Object.hasOwn(productSchemas, input.name) ? cleanProductEvent(input) : input),
    product: options.productAnalytics ? createProductAnalytics(store, engine, now, retentionDays) : undefined,
    identify: engine.identify,
    saveCohort: engine.saveCohort,
    // Trusted host lookup, usable inside a shared transaction.
    async hasCohort(scope: Scope, id: string, records: Pick<Records, 'get'> = store) {
      return Boolean(await records.get<Cohort>(scope.tenantId, collection(scope, 'cohorts'), key(id)));
    },
    async isCohortMember(actor: Actor, id: string) {
      if (!actor.consent) return false;
      const subject = key(actor.subject);
      const aliases = await engine.canonicalSubjects(actor);
      return (await engine.cohortMembers(actor, id)).has(aliases.get(subject) ?? subject);
    },
    deleteSubject: engine.deleteSubject,
    purge: engine.purge,
    ...createExperiments(store, engine, schemas, now),
    async report(actor: Actor, range: Window, report: SavedReport) {
      permission(actor, 'miner:read');
      return query(await engine.events(actor, range), report);
    },
    async saveReport(actor: Actor, report: SavedReport) {
      permission(actor, 'miner:admin');
      key(report.id);
      query([], report);
      await store.put(actor.tenantId, collection(actor, 'reports'), report);
      return report;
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
      return { events: Object.keys(schemas), reports, flags, experiments, cohorts };
    },
    async reports(actor: Actor) {
      permission(actor, 'miner:read');
      return store.list<SavedReport>(actor.tenantId, collection(actor, 'reports'));
    },
  };
}
