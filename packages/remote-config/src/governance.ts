import { createHash } from 'node:crypto';
import type { Document, JsonValue, Scope } from './types.js';
import { ConfigError, document, scopedKey } from './validation.js';
import { evaluateRollout } from './rollout.js';

export type Field = { type: 'string' | 'number' | 'boolean'; required: boolean };
export type ConfigSchema = {
  version: number;
  owner: string;
  namespace: 'public' | 'private';
  fields: Record<string, Field>;
};
export type TargetRule = {
  attribute: string;
  equals: string | boolean | number;
  effect: 'allow' | 'deny';
};
const name = /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/;
const reserved = /^(?:__proto__|constructor|prototype)$/;
const secretName =
  /(?:password|passwd|secret|private.?key|access.?token|refresh.?token|api.?key|authorization|credential)/i;
const secretValue =
  /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\bAKIA[A-Z0-9]{16}\b|\b(?:ghp_|github_pat_|sk_live_|xox[baprs]-)[A-Za-z0-9_-]{12,}|\bBearer\s+[A-Za-z0-9._~-]{16,}|\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b)/;
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function normalizeSchema(
  input: ConfigSchema,
  audience: 'public' | 'signed-in',
): ConfigSchema {
  const raw = document(input);
  const { version, owner, namespace, fields } = raw;
  if (
    Object.keys(raw).length !== 4 ||
    typeof version !== 'number' ||
    !Number.isSafeInteger(version) ||
    version < 1 ||
    typeof owner !== 'string' ||
    !name.test(owner) ||
    reserved.test(owner) ||
    namespace !== (audience === 'public' ? 'public' : 'private') ||
    !fields ||
    typeof fields !== 'object' ||
    Array.isArray(fields) ||
    Object.keys(fields).length > 64
  )
    throw new ConfigError('Invalid configuration schema metadata.');
  const result: Record<string, Field> = Object.create(null);
  for (const key of Object.keys(fields).sort()) {
    const field = fields[key];
    if (
      !name.test(key) ||
      reserved.test(key) ||
      secretName.test(key) ||
      !field ||
      typeof field !== 'object' ||
      Array.isArray(field) ||
      Object.keys(field).length !== 2 ||
      !['string', 'number', 'boolean'].includes(String(field.type)) ||
      typeof field.required !== 'boolean'
    )
      throw new ConfigError('Invalid schema field.');
    result[key] = { type: field.type as Field['type'], required: field.required };
  }
  return { version, owner, namespace, fields: result };
}

export function schemaChanges(previous: ConfigSchema, next: ConfigSchema): string[] {
  const issues: string[] = [];
  if (
    next.version < previous.version ||
    (next.version === previous.version && hash(previous) !== hash(next))
  )
    issues.push('Schema changes require a new version.');
  if (previous.namespace !== next.namespace || previous.owner !== next.owner)
    issues.push('Namespace or owner changed.');
  for (const [key, field] of Object.entries(previous.fields)) {
    const target = next.fields[key];
    if (!target || target.type !== field.type || (!field.required && target.required))
      issues.push('Breaking field change: ' + key);
  }
  for (const [key, field] of Object.entries(next.fields))
    if (!Object.hasOwn(previous.fields, key) && field.required)
      issues.push('New required field: ' + key);
  return issues;
}

/** Deliberately conservative heuristic, not a general secret scanner. */
export function rejectSecretLike(value: Document) {
  function visit(v: JsonValue): void {
    if (typeof v === 'string' && secretValue.test(v))
      throw new ConfigError(
        'Secret-like configuration value rejected. Use a host secret reference.',
      );
    if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object')
      for (const [key, item] of Object.entries(v)) {
        if (secretName.test(key))
          throw new ConfigError(
            'Sensitive configuration field rejected. Use a host secret reference.',
          );
        visit(item);
      }
  }
  visit(value);
}

export function validateTyped(value: Document, schema: ConfigSchema) {
  rejectSecretLike(value);
  for (const key of Object.keys(value))
    if (!Object.hasOwn(schema.fields, key)) throw new ConfigError('Unknown configuration field.');
  for (const [key, field] of Object.entries(schema.fields)) {
    if (!Object.hasOwn(value, key)) {
      if (field.required) throw new ConfigError('Required configuration field: ' + key);
    } else if (typeof value[key] !== field.type)
      throw new ConfigError('Expected ' + field.type + ' for field: ' + key);
  }
}

export function searchConfigKeys(value: Document, input: unknown) {
  if (typeof input !== 'string' || !input.trim() || input.length > 64)
    throw new ConfigError('Invalid key search.');
  const found: string[][] = [],
    query = input.toLowerCase();
  function visit(v: JsonValue, path: string[]): void {
    if (found.length >= 100 || !v || typeof v !== 'object' || Array.isArray(v)) return;
    for (const key of Object.keys(v).sort()) {
      if (found.length >= 100) break;
      const next = [...path, key];
      if (key.toLowerCase().includes(query)) found.push(next);
      visit(v[key], next);
    }
  }
  visit(value, []);
  return found;
}

export function exportConfig(
  scope: Scope,
  key: string,
  revision: number,
  value: Document,
  schemaVersion: number | null,
) {
  const body = {
    scope: { tenantId: scope.tenantId, projectId: scope.projectId, environment: scope.environment },
    key,
    revision,
    schemaVersion,
    value: document(value),
  };
  rejectSecretLike(body.value);
  return { ...body, digest: hash(body) };
}
export function inspectImport(scope: Scope, key: string, input: unknown, schema?: ConfigSchema) {
  const raw = document(input);
  if (
    Object.keys(raw).length !== 6 ||
    typeof raw.revision !== 'number' ||
    !Number.isSafeInteger(raw.revision) ||
    raw.revision < 1 ||
    raw.schemaVersion !== (schema?.version ?? null)
  )
    throw new ConfigError('Invalid configuration snapshot.');
  const expected = exportConfig(
    scope,
    key,
    raw.revision,
    document(raw.value),
    schema?.version ?? null,
  );
  if (
    raw.digest !== expected.digest ||
    raw.key !== key ||
    JSON.stringify(raw.scope) !== JSON.stringify(expected.scope)
  )
    throw new ConfigError('Snapshot scope or digest mismatch.', 409);
  if (schema) validateTyped(expected.value, schema);
  return expected.value;
}

export function previewTargeting(
  scope: Scope,
  key: string,
  input: unknown,
  subject: unknown,
  version: unknown,
  traits: unknown,
) {
  const scopeId = scopedKey(scope, key);
  const data = document(input),
    attributes = document(traits);
  rejectSecretLike(data);
  if (
    typeof subject !== 'string' ||
    !/^[a-zA-Z0-9_.:@-]{1,128}$/.test(subject) ||
    typeof version !== 'string' ||
    !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version) ||
    Object.keys(attributes).length > 16 ||
    Object.keys(data).length !== (Object.hasOwn(data, 'cohort') ? 5 : 4) ||
    (Object.hasOwn(data, 'cohort') &&
      (typeof data.cohort !== 'string' ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(data.cohort))) ||
    typeof data.enabled !== 'boolean' ||
    typeof data.percentage !== 'number' ||
    !Number.isSafeInteger(data.percentage) ||
    data.percentage < 0 ||
    data.percentage > 100 ||
    typeof data.minimumVersion !== 'string' ||
    !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(data.minimumVersion) ||
    !Array.isArray(data.rules) ||
    data.rules.length > 20
  )
    throw new ConfigError('Invalid rollout preview.');
  const rules = data.rules.map((rule) => {
    if (
      !rule ||
      typeof rule !== 'object' ||
      Array.isArray(rule) ||
      Object.keys(rule).length !== 3 ||
      typeof rule.attribute !== 'string' ||
      !name.test(rule.attribute) ||
      reserved.test(rule.attribute) ||
      !['string', 'boolean', 'number'].includes(typeof rule.equals) ||
      (rule.effect !== 'allow' && rule.effect !== 'deny')
    )
      throw new ConfigError('Invalid targeting rule.');
    return rule as TargetRule;
  });
  rejectSecretLike(attributes);
  // A fixture preview is not authoritative membership evidence.
  if (Object.hasOwn(data, 'cohort'))
    return { enabled: false, reason: 'cohort-membership-unverified' };
  const matches = (rule: TargetRule) =>
    Object.hasOwn(attributes, rule.attribute) && attributes[rule.attribute] === rule.equals;
  const policy = {
    enabled: data.enabled,
    percentage: data.percentage,
    minimumVersion: data.minimumVersion,
  };
  const stable = hash([scope.tenantId, scopeId, subject]);
  const eligible = evaluateRollout({ ...policy, percentage: 100 }, version, stable);
  if (!eligible) return { enabled: false, reason: 'disabled-or-version' };
  if (rules.some((rule) => rule.effect === 'deny' && matches(rule)))
    return { enabled: false, reason: 'deny-rule' };
  if (rules.some((rule) => rule.effect === 'allow' && matches(rule)))
    return { enabled: true, reason: 'allow-rule' };
  return { enabled: evaluateRollout(policy, version, stable), reason: 'percentage' };
}
