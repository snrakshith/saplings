import type { Request, Response } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';

export const headerToken = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

/** Node can collapse singleton headers; inspect raw pairs as well as parsed values. */
export function singletonHeader(
  req: Pick<Request, 'headers'> & Partial<Pick<Request, 'rawHeaders'>>,
  name: string,
): string | undefined {
  const key = name.toLowerCase();
  let count = 0;
  const raw = req.rawHeaders ?? [];
  for (let i = 0; i < raw.length; i += 2) if (raw[i]?.toLowerCase() === key) count++;
  const value = req.headers[key];
  if (
    count > 1 ||
    Array.isArray(value) ||
    (typeof value === 'string' &&
      Array.from(value).some((char) => char.charCodeAt(0) <= 31 || char.charCodeAt(0) === 127))
  )
    throw new HttpError('AMBIGUOUS_HEADER', 'Ambiguous or invalid request header', 400);
  if (count === 1 && value === undefined)
    throw new HttpError('AMBIGUOUS_HEADER', 'Ambiguous or invalid request header', 400);
  return value;
}

export function appendVary(res: Response, ...names: string[]): void {
  const existing = String(res.getHeader('Vary') ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  if (existing.includes('*')) return;
  for (const name of names)
    if (!existing.some((value) => value.toLowerCase() === name.toLowerCase())) existing.push(name);
  res.setHeader('Vary', existing.join(', '));
}
