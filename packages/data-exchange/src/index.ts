export type ImportRecord = Record<string, unknown>;

export interface ImportIssue {
  row: number;
  reason: string;
}

function record(value: unknown): ImportRecord {
  let nodes = 0;
  function visit(input: unknown, depth: number): void {
    if (++nodes > 10000 || depth > 24) throw Error('Import complexity limit');
    if (input === null || typeof input === 'boolean' || typeof input === 'string') return;
    if (typeof input === 'number' && Number.isFinite(input)) return;
    if (!input || typeof input !== 'object') throw Error('Invalid JSON value');
    const prototype = Object.getPrototypeOf(input);
    if (!Array.isArray(input) && prototype !== Object.prototype && prototype !== null)
      throw Error('Expected plain JSON object');
    const descriptors = Object.getOwnPropertyDescriptors(input);
    if (Array.isArray(input) && Object.keys(descriptors).length !== input.length + 1)
      throw Error('Invalid array');
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (Array.isArray(input) && key === 'length') continue;
      if (
        ['__proto__', 'constructor', 'prototype'].includes(key) ||
        !('value' in descriptor) ||
        !descriptor.enumerable ||
        (Array.isArray(input) && !/^(0|[1-9][0-9]*)$/.test(key))
      )
        throw Error('Unsafe JSON field');
      visit(descriptor.value, depth + 1);
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Expected import record');
  visit(value, 0);
  if (new TextEncoder().encode(JSON.stringify(value)).length > 64 * 1024)
    throw Error('Import row too large');
  return structuredClone(value) as ImportRecord;
}

/** Bounded dry run; no authorization or persistence. */
export function previewImport(
  rows: readonly unknown[],
  validate: (row: ImportRecord) => ImportRecord,
  maxRows = 1000,
) {
  if (!Number.isSafeInteger(maxRows) || maxRows < 1 || maxRows > 10000)
    throw Error('Invalid row limit');
  if (!Array.isArray(rows) || rows.length > maxRows) throw Error('Import row limit exceeded');
  const valid: { row: number; value: ImportRecord }[] = [];
  const issues: ImportIssue[] = [];
  for (let index = 0; index < rows.length; index++) {
    try {
      valid.push({ row: index + 1, value: record(validate(record(rows[index]))) });
    } catch {
      issues.push({ row: index + 1, reason: 'Row validation failed' });
    }
  }
  return { valid, issues, canCommit: issues.length === 0 };
}

export function validateImportColumns(columns: readonly string[]) {
  if (!Array.isArray(columns) || columns.length < 1 || columns.length > 200)
    throw Error('Invalid column count');
  const names = Array.from(columns, (column) => {
    if (typeof column !== 'string' || !column.trim() || column.length > 128)
      throw Error('Invalid column');
    return column.trim();
  });
  if (
    new Set(names).size !== names.length ||
    names.some((name) => ['__proto__', 'constructor', 'prototype'].includes(name))
  )
    throw Error('Duplicate or unsafe column');
  return names;
}
