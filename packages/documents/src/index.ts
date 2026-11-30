export type CsvCell = string | number | boolean | null | undefined;

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => CsvCell;
}

export interface CsvOptions {
  maxRows?: number;
  maxBytes?: number;
  /** Default true: prefix spreadsheet formula-like strings with an apostrophe. */
  protectFormulas?: boolean;
}

function encodeCell(value: CsvCell, protect: boolean): string {
  if (typeof value === 'number' && !Number.isFinite(value))
    throw new Error('Non-finite CSV number');
  if (value == null) return '';
  let text = String(value);
  if (protect && typeof value === 'string' && /^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/u.test(text))
    text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

/** RFC 4180-style CSV with explicit limits and spreadsheet formula protection. */
export function exportCsv<T>(
  rows: Iterable<T>,
  columns: readonly CsvColumn<T>[],
  options: CsvOptions = {},
): string {
  const maxRows = options.maxRows ?? 10000;
  const maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
  if (
    !Number.isSafeInteger(maxRows) ||
    maxRows < 0 ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    columns.length < 1 ||
    columns.length > 500
  )
    throw new Error('Invalid CSV limits');
  const protect = options.protectFormulas !== false;
  const encoder = new TextEncoder();
  const lines: string[] = [];
  let bytes = 0;
  function append(cells: readonly CsvCell[]) {
    const line = cells.map((cell) => encodeCell(cell, protect)).join(',') + '\r\n';
    bytes += encoder.encode(line).byteLength;
    if (bytes > maxBytes) throw new Error('CSV byte limit exceeded');
    lines.push(line);
  }
  append(columns.map((column) => column.header));
  let count = 0;
  for (const row of rows) {
    if (++count > maxRows) throw new Error('CSV row limit exceeded');
    append(columns.map((column) => column.value(row)));
  }
  return lines.join('');
}

export * from './template.js';
