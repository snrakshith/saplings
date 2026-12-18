import type { ServerResponse } from 'node:http';

export const responseOpen = (res: ServerResponse) =>
  !res.headersSent && !res.writableEnded && !res.destroyed;

/** Preserve existing application payload shapes. Success envelopes are opt-in. */
export function json(res: ServerResponse, status: number, body: unknown): void {
  if (!responseOpen(res)) return;
  if (!Number.isInteger(status) || status < 200 || status > 599 || [204, 205, 304].includes(status))
    throw new TypeError('Invalid JSON response status');
  const encoded = JSON.stringify(body);
  if (encoded === undefined) throw new TypeError('JSON response required');
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(encoded);
}
export function sendSuccess<T>(res: ServerResponse, data: T, status = 200): void {
  if (!Number.isInteger(status) || status < 200 || status >= 300)
    throw new TypeError('Invalid success status');
  const correlationId = res.getHeader('X-Request-ID');
  json(res, status, {
    data,
    ...(typeof correlationId === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(correlationId)
      ? { correlationId }
      : {}),
  });
}
export function sendNoContent(res: ServerResponse, status: 204 | 205 = 204): void {
  if (!responseOpen(res)) return;
  if (status !== 204 && status !== 205) throw new TypeError('Invalid empty response status');
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  res.removeHeader('Content-Type');
  res.removeHeader('Content-Length');
  res.end();
}
