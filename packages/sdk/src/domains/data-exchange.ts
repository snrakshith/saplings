import { fail, integer, object, text } from '../runtime/primitives.js';
import type { JsonRecord } from '../types.js';

export interface ImportIssue {
  row: number;
  reason: string;
}

/** Bounded dry run. No persistence; caller controls authorization and transaction. */
export function previewImport(
  rows: readonly unknown[],
  validate: (row: JsonRecord) => JsonRecord,
  maxRows = 1000,
) {
  integer(maxRows, 'max rows', 1, 10000);
  if (!Array.isArray(rows) || rows.length > maxRows) return fail('Import row limit exceeded');
  const valid: { row: number; value: JsonRecord }[] = [];
  const issues: ImportIssue[] = [];
  for (let index = 0; index < rows.length; index++) {
    try {
      const raw = object(rows[index]);
      if (Buffer.byteLength(JSON.stringify(raw)) > 64 * 1024) return fail('Import row too large');
      const value = object(validate(structuredClone(raw)));
      if (Buffer.byteLength(JSON.stringify(value)) > 64 * 1024)
        return fail('Validated row too large');
      valid.push({ row: index + 1, value: structuredClone(value) });
    } catch {
      issues.push({ row: index + 1, reason: 'Row validation failed' });
    }
  }
  return { valid, issues, canCommit: issues.length === 0 };
}

/** Reject duplicate column names and unsafe field names before mapping input. */
export function validateImportColumns(columns: readonly string[]) {
  if (!Array.isArray(columns) || columns.length < 1 || columns.length > 200)
    return fail('Invalid column count');
  const names = Array.from(columns, (column) => text(column, 'column', 128).trim());
  if (
    new Set(names).size !== names.length ||
    names.some((name) => ['__proto__', 'constructor', 'prototype'].includes(name))
  )
    return fail('Duplicate or unsafe column');
  return names;
}
