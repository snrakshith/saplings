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
