export type TemplateValues = Readonly<Record<string, string | number | boolean | null>>;

export interface TemplateOptions {
  maxTemplateBytes?: number;
  maxOutputBytes?: number;
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });

/** HTML text-node interpolation only. Templates must be trusted; no expressions or raw HTML values. */
export function renderHtmlTemplate(
  template: string,
  values: TemplateValues,
  options: TemplateOptions = {},
): string {
  const templateLimit = options.maxTemplateBytes ?? 65536;
  const outputLimit = options.maxOutputBytes ?? 1024 * 1024;
  const encoder = new TextEncoder();
  if (
    !Number.isSafeInteger(templateLimit) ||
    templateLimit < 1 ||
    !Number.isSafeInteger(outputLimit) ||
    outputLimit < 1 ||
    encoder.encode(template).byteLength > templateLimit
  )
    throw new Error('Invalid template limit');
  const chunks: string[] = [];
  let size = 0;
  function append(value: string) {
    size += encoder.encode(value).byteLength;
    if (size > outputLimit) throw new Error('Template output limit exceeded');
    chunks.push(value);
  }
  let offset = 0;
  for (const match of template.matchAll(/{{\s*([A-Za-z][A-Za-z0-9_]{0,127})\s*}}/g)) {
    const index = match.index;
    const prefix = template.slice(offset, index);
    if (prefix.includes('{{') || prefix.includes('}}')) throw new Error('Invalid template token');
    append(prefix);
    const key = match[1];
    if (!Object.hasOwn(values, key)) throw new Error('Missing template value: ' + key);
    const value = values[key];
    if (
      value !== null &&
      typeof value !== 'string' &&
      typeof value !== 'boolean' &&
      (typeof value !== 'number' || !Number.isFinite(value))
    )
      throw new Error('Invalid template value');
    append(escapeHtml(value === null ? '' : String(value)));
    offset = index + match[0].length;
  }
  const suffix = template.slice(offset);
  if (suffix.includes('{{') || suffix.includes('}}')) throw new Error('Invalid template token');
  append(suffix);
  return chunks.join('');
}
