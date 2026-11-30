'use client';
import { useId, type FormEvent, type ReactNode } from 'react';

export type FormErrors<T> = Partial<Record<keyof T, string>>;
export interface Field<T> {
  name: keyof T & string;
  label: string;
  type?: 'text' | 'email' | 'password' | 'number';
}
export function validateForm<T>(
  values: T,
  validators: Partial<{ [K in keyof T]: (value: T[K], values: T) => string | undefined }>,
): FormErrors<T> {
  const errors: FormErrors<T> = {};
  for (const key of Object.keys(validators) as (keyof T)[]) {
    const message = validators[key]?.(values[key], values);
    if (message) errors[key] = message;
  }
  return errors;
}
/** Controlled, string-valued fields. The application owns validation and submission. */
export function SchemaForm<T extends Record<string, string>>({
  fields,
  values,
  errors,
  onChange,
  onSubmit,
  children,
}: {
  fields: readonly Field<T>[];
  values: T;
  errors?: FormErrors<T>;
  onChange: (name: keyof T & string, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <form onSubmit={onSubmit}>
      {fields.map((field) => {
        const error = errors?.[field.name];
        return (
          <label key={field.name} style={{ display: 'block' }}>
            <span>{field.label}</span>
            <input
              name={field.name}
              type={field.type ?? 'text'}
              value={values[field.name] ?? ''}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-${field.name}-error` : undefined}
              onChange={(event) => onChange(field.name, event.target.value)}
            />
            {error && (
              <span id={`${id}-${field.name}-error`} role="alert">
                {error}
              </span>
            )}
          </label>
        );
      })}
      {children}
    </form>
  );
}

/** Maps Zod-compatible schemas, including @saplings/validations, to field errors. */
export async function validateSchema<T extends Record<string, unknown>>(
  schema: {
    safeParseAsync(value: unknown): Promise<
      | { success: true; data: T }
      | {
          success: false;
          error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] };
        }
    >;
  },
  input: unknown,
): Promise<
  { success: true; data: T } | { success: false; errors: FormErrors<T>; formErrors: string[] }
> {
  const result = await schema.safeParseAsync(input);
  if (result.success) return result;
  const errors: FormErrors<T> = {};
  const formErrors: string[] = [];
  for (const issue of result.error.issues) {
    const key = issue.path[0];
    if (typeof key !== 'string') formErrors.push(issue.message);
    else if (!Object.hasOwn(errors, key))
      Object.defineProperty(errors, key, {
        value: issue.message,
        enumerable: true,
        configurable: true,
      });
  }
  return { success: false, errors, formErrors };
}

/** Bound a step index for controlled multistep forms. */
export function moveStep(current: number, count: number, direction: -1 | 1): number {
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    !Number.isSafeInteger(current) ||
    current < 0 ||
    current >= count
  )
    throw new Error('Invalid form step');
  return Math.max(0, Math.min(count - 1, current + direction));
}
