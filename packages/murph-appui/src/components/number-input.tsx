import React from 'react';
import { Box, Stack, Typography } from './primitives.js';
import { Input, type InputProps, Checkbox } from './forms.js';
import { IconButton } from './icon-button.js';
export interface NumberInputProps {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
}
export function NumberInput({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  disabled,
}: NumberInputProps) {
  const update = (n: number) => onChange(Math.max(min ?? -Infinity, Math.min(max ?? Infinity, n)));
  return (
    <Stack direction="row" align="center" gap={1}>
      <IconButton
        label="Decrease"
        disabled={disabled || (value !== null && min !== undefined && value <= min)}
        onPress={() => update((value ?? 0) - step)}
      >
        −
      </IconButton>
      <Input
        label={label}
        value={value === null ? '' : String(value)}
        keyboardType="numeric"
        editable={!disabled}
        onChangeText={(s) => {
          if (!s) onChange(null);
          else if (Number.isFinite(Number(s))) onChange(Number(s));
        }}
      />
      <IconButton
        label="Increase"
        disabled={disabled || (value !== null && max !== undefined && value >= max)}
        onPress={() => update((value ?? 0) + step)}
      >
        +
      </IconButton>
    </Stack>
  );
}
