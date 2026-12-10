/** Encode scalar query values without interpolating untrusted strings into URLs. */
export function withQuery(
  path: string,
  values: Readonly<Record<string, string | number | boolean | null | undefined>>,
): string {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.includes('#'))
    throw new Error('Expected an origin-relative path');
  const url = new URL(path, 'https://query.invalid');
  if (url.origin !== 'https://query.invalid') throw new Error('Invalid query path');
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  return url.pathname + url.search;
}
