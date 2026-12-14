/** Downloads an already-authorized server projection, never raw events. */
export function downloadAnalytics(filename: string, snapshot: unknown) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Flatten authorized aggregate results to a portable CSV, with spreadsheet formula protection. */
export function downloadInsightCsv(filename: string, snapshot: unknown) {
  const rows: string[][] = [['field', 'value']];
  function visit(value: unknown, path: string) {
    if (Array.isArray(value)) value.forEach((item, index) => visit(item, path + '[' + index + ']'));
    else if (value !== null && typeof value === 'object')
      Object.entries(value).forEach(([key, item]) => visit(item, path ? path + '.' + key : key));
    else rows.push([path, value === null || value === undefined ? '' : String(value)]);
  }
  visit(snapshot, '');
  const cell = (value: string) =>
    '"' +
    (/^[\s]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value).replaceAll(
      '"',
      '""',
    ) +
    '"';
  const blob = new Blob([rows.map((row) => row.map(cell).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
