import React from 'react';
import { Box, Stack, Typography } from './primitives.js';
export interface FormControlProps {
  label: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  children: (field: {
    accessibilityLabel: string;
    accessibilityLabelledBy: string;
    nativeID: string;
    accessibilityHint?: string;
  }) => React.ReactNode;
}
export function FormControl({ label, error, helperText, required, children }: FormControlProps) {
  const id = React.useId();
  return (
    <Box gap={1}>
      <Typography nativeID={id + '-label'}>
        {label}
        {required ? ' *' : ''}
      </Typography>
      {children({
        accessibilityLabel: label,
        accessibilityLabelledBy: id + '-label',
        nativeID: id,
        accessibilityHint: error || helperText,
      })}
      {(error || helperText) && (
        <Typography
          color={error ? 'error' : 'muted'}
          accessibilityRole={error ? 'alert' : undefined}
        >
          {error || helperText}
        </Typography>
      )}
    </Box>
  );
}
