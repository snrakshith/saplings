import { z } from 'zod/v4';
import { object } from './index.js';
import type { Schema } from '../types.js';

export function schemaFor(definition: Schema) {
  const required = definition.required as string[];
  const fields: Record<string, z.ZodType> = {};
  for (const [name, value] of Object.entries(object(definition.properties))) {
    const field = object(value);
    const rule =
      field.type === 'array'
        ? z
            .array(z.enum(object(field.items).enum as [string, ...string[]]))
            .max(Number(field.maxItems))
            .refine((items) => !field.uniqueItems || new Set(items).size === items.length)
        : field.type === 'integer'
          ? z.number().int().min(Number(field.minimum)).max(Number(field.maximum))
          : Array.isArray(field.enum)
            ? z.enum(field.enum as [string, ...string[]])
            : z
                .string()
                .min(Number(field.minLength ?? 1))
                .max(Number(field.maxLength ?? 4096));
    fields[name] = required.includes(name) ? rule : rule.optional();
  }
  return z.strictObject(fields);
}
