import { environments } from './contracts.ts';
import type { ConfigInput, EventInput, EventScope, Json, JsonObject } from './contracts.ts';

export const validName = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}$/.test(value);

function jsonValue(value: unknown, depth: number): value is Json {
  if (depth > 24) return false;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((item) => jsonValue(item, depth + 1));
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return Object.entries(value).every(([key, item]) =>
    !key.startsWith('$') && !key.includes('.') && !key.includes('\0') &&
    !['__proto__', 'constructor', 'prototype'].includes(key) && jsonValue(item, depth + 1));
}

export function jsonObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && jsonValue(value, 0);
}
function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
export function configInput(value: unknown): ConfigInput | null {
  const body = record(value);
  if (!body || !validName(body.name) || !jsonObject(body.data)) return null;
  if(body.projectId!==undefined&&!validName(body.projectId))return null;
  const environment = body.environment;
  if (environment !== undefined && !environments.some(x => x === environment)) return null;
  const bump = body.bumpType;
  if (bump !== undefined && bump !== 'major' && bump !== 'minor' && bump !== 'patch') return null;
  return { name: body.name, data: body.data, bumpType: bump,...(body.projectId===undefined?{}:{projectId:body.projectId as string}), ...(environment === undefined ? {} : { environment: environment as (typeof environments)[number] }) };
}
export function eventScope(value: unknown): EventScope | null {
  const body = record(value);
  if (!body || !validName(body.projectId)) return null;
  const environment = environments.find((item) => item === body.environment);
  return environment ? { projectId: body.projectId, environment } : null;
}
export function eventInput(value: unknown): EventInput | null {
  const body = record(value);
  const scope = eventScope(value);
  if (!body || !scope || typeof body.event !== 'string' || !body.event.trim() || body.event.length > 120 ||
    typeof body.distinctId !== 'string' || !body.distinctId.trim() || body.distinctId.length > 200 ||
    (body.eventId !== undefined && !validName(body.eventId)) ||
    (body.properties !== undefined && !jsonObject(body.properties))) return null;
  return { ...scope, event: body.event, distinctId: body.distinctId, eventId: body.eventId, properties: body.properties };
}
