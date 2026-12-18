import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { singletonHeader } from '../security/headers.js';
import { capturedBody } from './raw-body.js';

const parsed = new WeakSet<Request>();
const unsafe = new Set(['__proto__', 'prototype', 'constructor']);
const invalidBody = () => new HttpError('INVALID_BODY', 'Malformed request body', 400);
function decode(req: Request, media: string) {
  if (parsed.has(req) || req.body !== undefined)
    throw new HttpError('BODY_ALREADY_PARSED', 'Request body already parsed', 400);
  const header = singletonHeader(req, 'content-type');
  const parts = (header ?? '').split(';').map((part) => part.trim().toLowerCase());
  if (
    parts[0] !== media ||
    parts.length > 2 ||
    (parts.length === 2 && !/^charset\s*=\s*(?:utf-8|"utf-8")$/.test(parts[1]))
  )
    throw new HttpError('UNSUPPORTED_MEDIA_TYPE', 'Unsupported content type or charset', 415);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(capturedBody(req));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw invalidBody();
  }
}
function parser(run: (req: Request) => unknown): Middleware {
  return (req, _res, next) => {
    try {
      req.body = run(req);
      parsed.add(req);
    } catch (error) {
      return next(error);
    }
    next();
  };
}
function bounded(value: number, max: number) {
  if (!Number.isSafeInteger(value) || value < 1 || value > max)
    throw new TypeError('Invalid parser limit');
  return value;
}
export interface JsonBodyOptions {
  maxDepth?: number;
  maxNodes?: number;
  allowPrimitive?: boolean;
}
export function parseJsonBody(options: JsonBodyOptions = {}): Middleware {
  const maxDepth = bounded(options.maxDepth ?? 32, 128);
  const maxNodes = bounded(options.maxNodes ?? 10_000, 100_000);
  const allowPrimitive = options.allowPrimitive === true;
  return parser((req) => {
    const text = decode(req, 'application/json');
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw invalidBody();
    }
    if (!allowPrimitive && (value === null || typeof value !== 'object')) throw invalidBody();
    const stack: { value: unknown; depth: number }[] = [{ value, depth: 0 }];
    let nodes = 0;
    while (stack.length) {
      const item = stack.pop()!;
      if (++nodes > maxNodes || item.depth > maxDepth) throw invalidBody();
      if (typeof item.value === 'number' && !Number.isFinite(item.value)) throw invalidBody();
      if (item.value && typeof item.value === 'object') {
        for (const [key, child] of Object.entries(item.value)) {
          if (unsafe.has(key) || stack.length + nodes >= maxNodes) throw invalidBody();
          stack.push({ value: child, depth: item.depth + 1 });
        }
      }
    }
    return value;
  });
}
export interface FormBodyOptions {
  maxFields?: number;
  maxFieldBytes?: number;
}
export function parseFormBody(options: FormBodyOptions = {}): Middleware {
  const maxFields = bounded(options.maxFields ?? 100, 1000);
  const maxFieldBytes = bounded(options.maxFieldBytes ?? 8192, 1_048_576);
  return parser((req) => {
    const text = decode(req, 'application/x-www-form-urlencoded');
    const output: Record<string, string> = Object.create(null);
    if (!text) return output;
    const pairs = text.split('&', maxFields + 1);
    if (pairs.length > maxFields) throw invalidBody();
    const decodePart = (part: string) => {
      try {
        return decodeURIComponent(part.replace(/\+/g, ' '));
      } catch {
        throw invalidBody();
      }
    };
    for (const pair of pairs) {
      const separator = pair.indexOf('=');
      const name = decodePart(separator < 0 ? pair : pair.slice(0, separator));
      const value = decodePart(separator < 0 ? '' : pair.slice(separator + 1));
      if (
        !name ||
        unsafe.has(name) ||
        Object.hasOwn(output, name) ||
        Buffer.byteLength(name) > maxFieldBytes ||
        Buffer.byteLength(value) > maxFieldBytes
      )
        throw invalidBody();
      output[name] = value;
    }
    return output;
  });
}
