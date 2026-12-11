import React from 'react';
import { Box, Stack, Typography } from './primitives.js';
import { Input, type InputProps, Checkbox } from './forms.js';
import { Button } from './feedback.js';
export interface DatePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  onPick?: () => Promise<string | null>;
}
export function DatePicker({
  label,
  value,
  onChange,
  min,
  max,
  disabled,
  onPick,
}: DatePickerProps) {
  return (
    <Box gap={1}>
      <Input
        label={label}
        value={value}
        onChangeText={onChange}
        placeholder="YYYY-MM-DD"
        editable={!disabled}
        helperText={
          [min && 'Min ' + min, max && 'Max ' + max].filter(Boolean).join(' · ') || undefined
        }
      />
      {onPick && (
        <Button
          disabled={disabled}
          onPress={() => {
            void onPick()
              .then((v) => {
                if (v !== null && (!min || v >= min) && (!max || v <= max)) onChange(v);
              })
              .catch(() => {});
          }}
        >
          Choose date
        </Button>
      )}
    </Box>
  );
}
