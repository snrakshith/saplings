import {createHash} from 'node:crypto';
import {InputError} from '../delivery/input.ts';
export const metrics = {
  'release.gates': { unit: '%', direction: 'min', max: 100 },
  'tests.passRate': { unit: '%', direction: 'min', max: 100 },
  'tests.failed': { unit: 'count', direction: 'max', max: 1000000 },
  'tests.skipped': { unit: 'count', direction: 'max', max: 1000000 },
  'accessibility.automated': { unit: '%', direction: 'min', max: 100 },
  'accessibility.manual': { unit: '%', direction: 'min', max: 100 },
  'dependencies.freshness': { unit: '%', direction: 'min', max: 100 },
  'coverage.lines': { unit: '%', direction: 'min', max: 100 },
  'coverage.branches': { unit: '%', direction: 'min', max: 100 },
  'performance.p95': { unit: 'ms', direction: 'max', max: 3600000 },
  'performance.p99': { unit: 'ms', direction: 'max', max: 3600000 },
  'performance.throughput': { unit: 'requests/s', direction: 'min', max: 1000000000 },
} as const;
export type Metric = keyof typeof metrics;
export type Rule = {
  metric: Metric;
  source: string;
  context: string;
  threshold: number;
  maxAgeMs: number;
  maxRegression: number;
  control?: string;
  exception?: { expiresAt: number; ticket: string };
};
type Actor = {
  id: string;
  role: string;
  projects: readonly string[];
  environments?: readonly string[];
};
type TrustedKey = {
  id: string;
  source: string;
  publicKey: string;
  validFrom: number;
  validUntil: number;
  revoked?: boolean;
};
export type Statement = {
  project: string;
  environment: string;
  commit: string;
  source: string;
  context: string;
  keyId: string;
  observedAt: number;
  expiresAt: number;
  artifactDigest: string;
};
type Policy = {
  revision: number;
  rules: Rule[];
  author: string;
  digest: string;
  state: 'draft' | 'active' | 'superseded';
  reviewer: string | null;
};
type Observation = Statement & {
  metric: Metric;
  value: number;
  unit: string;
  id: string;
  signerFingerprint: string;
  unavailable?: boolean;
  details?: Record<string, unknown>;
};
const DAY = 86400000;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const invalid = (message: string, status = 400): never => {
  throw new InputError(message, status);
};
const key = (value: unknown): string =>
  typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(value)
    ? value
    : invalid('Invalid scorecard identifier.');
const hex = (value: unknown, length: number): string =>
  typeof value === 'string' && value.length === length && /^[a-f0-9]+$/.test(value)
    ? value
    : invalid('Invalid evidence digest or commit.');
const number = (value: unknown, min: number, max: number, integer = false): number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max &&
  (!integer || Number.isSafeInteger(value))
    ? value
    : invalid('Invalid scorecard number.');
function exact(value: unknown, fields: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== fields.length ||
    fields.some((field) => !Object.hasOwn(value, field))
  )
    invalid('Invalid scorecard document.');
  return value as Record<string, unknown>;
}
function metric(value: unknown): Metric {
  return typeof value === 'string' && Object.hasOwn(metrics, value)
    ? (value as Metric)
    : invalid('Unknown scorecard metric.');
}
function authorize(actor: Actor, project: string, environment: string, roles: string[]) {
  key(project);
  if (!['development', 'staging', 'production'].includes(environment))
    invalid('Invalid scorecard environment.');
  if (
    !actor.id ||
    !roles.includes(actor.role) ||
    (actor.role !== 'admin' &&
      (!actor.projects.includes(project) ||
        (actor.environments && !actor.environments.includes(environment))))
  )
    invalid('Scorecard permission denied.', 403);
}
export function rules(input: unknown): Rule[] {
  if (!Array.isArray(input) || !input.length || input.length > 20)
    return invalid('Select 1–20 scorecard rules.');
  const list = input.map((raw) => {
    const optional = ['control', 'exception'].filter(
      (field) => raw && typeof raw === 'object' && Object.hasOwn(raw, field),
    );
    const row = exact(raw, [
      'metric',
      'source',
      'context',
      'threshold',
      'maxAgeMs',
      'maxRegression',
      ...optional,
    ]);
    const id = metric(row.metric);
    return {
      metric: id,
      source: key(row.source),
      context: key(row.context),
      threshold: number(row.threshold, 0, metrics[id].max),
      maxAgeMs: number(row.maxAgeMs, 60000, 30 * DAY, true),
      maxRegression: number(row.maxRegression, 0, metrics[id].max),
      ...(optional.includes('control') ? { control: key(row.control) } : {}),
      ...(optional.includes('exception') ? { exception: parseException(row.exception) } : {}),
    };
  });
  if (
    new Set(list.map((row) => JSON.stringify([row.metric, row.source, row.context]))).size !==
    list.length
  )
    invalid('Duplicate scorecard rule.');
  return list;
}
function parseException(input: unknown) {
  const row = exact(input, ['expiresAt', 'ticket']);
  return {
    expiresAt: number(row.expiresAt, 1, Number.MAX_SAFE_INTEGER, true),
    ticket: key(row.ticket),
  };
}
/** Stable, ordered signing input. The artifact hash binds exact UTF-8 bytes. */
export function scorecardStatement(input: unknown): Statement {
  const row = exact(input, [
    'project',
    'environment',
    'commit',
    'source',
    'context',
    'keyId',
    'observedAt',
    'expiresAt',
    'artifactDigest',
  ]);
  const observedAt = number(row.observedAt, 0, Number.MAX_SAFE_INTEGER, true);
  const expiresAt = number(
    row.expiresAt,
    observedAt + 1,
    Math.min(Number.MAX_SAFE_INTEGER, observedAt + 30 * DAY),
    true,
  );
  const environment = key(row.environment);
  if (!['development', 'staging', 'production'].includes(environment))
    invalid('Invalid scorecard environment.');
  return {
    project: key(row.project),
    environment,
    commit: hex(row.commit, 40),
    source: key(row.source),
    context: key(row.context),
    keyId: key(row.keyId),
    observedAt,
    expiresAt,
    artifactDigest: hex(row.artifactDigest, 64),
  };
}
