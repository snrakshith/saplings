import React from 'react';
export interface FormControlProps {
  label: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  id?: string;
  children: (field: {
    id: string;
    'aria-describedby'?: string;
    'aria-invalid'?: boolean;
    required?: boolean;
  }) => React.ReactNode;
}
export function FormControl({
  label,
  error,
  helperText,
  required,
  id,
  children,
}: FormControlProps) {
  const generated = React.useId();
  const field = id ?? generated;
  const help = error || helperText;
  return (
    <div>
      <label htmlFor={field}>
        {label}
        {required ? ' *' : ''}
      </label>
      {children({
        id: field,
        'aria-describedby': help ? field + '-help' : undefined,
        'aria-invalid': error ? true : undefined,
        required,
      })}
      {help && (
        <div id={field + '-help'} role={error ? 'alert' : undefined}>
          {help}
        </div>
      )}
    </div>
  );
}
