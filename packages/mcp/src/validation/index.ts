import type { Arguments, Schema } from '../types.js';

export function object(value: unknown): Arguments {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Expected an object');
  return value as Arguments;
}

export function string(args: Arguments, key: string, max = 256): string {
  const value = args[key];
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw new Error('Invalid argument: ' + key);
  return value;
}

export function identifier(args: Arguments, key = 'name'): string {
  const value = string(args, key, 64);
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value)) throw new Error('Invalid identifier: ' + key);
  return value;
}

export function limit(args: Arguments, fallback = 25): number {
  const value = args.limit ?? fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 100)
    throw new Error('Invalid limit');
  return value;
}

export const text = (maxLength = 256) => ({ type: 'string', minLength: 1, maxLength });
export const enumeration = (...values: string[]) => ({ type: 'string', enum: values });
export function schema(properties: Record<string, unknown> = {}, required: string[] = []): Schema {
  return { type: 'object', properties, required, additionalProperties: false };
}

export function validateArguments(value: unknown, definition: Schema): Arguments {
  const args = value === undefined ? {} : object(value);
  const properties = object(definition.properties);
  const required = definition.required as string[];
  for (const name of Object.keys(args))
    if (!Object.hasOwn(properties, name)) throw new Error('Unknown argument: ' + name);
  for (const name of required)
    if (!Object.hasOwn(args, name)) throw new Error('Missing argument: ' + name);
  for (const [name, value] of Object.entries(args)) {
    const property = object(properties[name]);
    if (property.type === 'string') {
      if (
        typeof value !== 'string' ||
        value.length < Number(property.minLength ?? 0) ||
        value.length > Number(property.maxLength ?? 4096) ||
        (Array.isArray(property.enum) && !property.enum.includes(value))
      )
        throw new Error('Invalid argument: ' + name);
    } else if (property.type === 'array') {
      const items = object(property.items);
      if (
        !Array.isArray(value) ||
        value.length > Number(property.maxItems) ||
        (property.uniqueItems && new Set(value).size !== value.length) ||
        !Array.isArray(items.enum) ||
        value.some((item) => typeof item !== 'string' || !(items.enum as string[]).includes(item))
      )
        throw new Error('Invalid argument: ' + name);
    } else if (property.type === 'integer') {
      if (
        typeof value !== 'number' ||
        !Number.isSafeInteger(value) ||
        value < Number(property.minimum) ||
        value > Number(property.maximum)
      )
        throw new Error('Invalid argument: ' + name);
    }
  }
  return args;
}
