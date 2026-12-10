import React from 'react';
import { Box, Stack, Typography } from './primitives.js';
import { Input, type InputProps, Checkbox } from './forms.js';
import { Button } from './feedback.js';
export interface TimePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  onPick?: () => Promise<string | null>;
}
export function TimePicker({
  label,
  value,
  onChange,
  min,
  max,
  disabled,
  onPick,
}: TimePickerProps) {
  return (
    <Box gap={1}>
      <Input
        label={label}
        value={value}
        onChangeText={onChange}
        placeholder="HH:mm"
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
          Choose time
        </Button>
      )}
    </Box>
  );
}
