import React from 'react';
import { Box, Stack, Typography } from './primitives.js';
import { Input, type InputProps, Checkbox } from './forms.js';
export interface MultiSelectProps {
  label: string;
  options: readonly { value: string; label: string; disabled?: boolean }[];
  value: readonly string[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
}
export function MultiSelect({ label, options, value, onChange, disabled }: MultiSelectProps) {
  const [search, setSearch] = React.useState('');
  return (
    <Box gap={1}>
      <Input
        label={'Search ' + label}
        value={search}
        onChangeText={setSearch}
        editable={!disabled}
      />
      {options
        .filter((o) => o.label.toLowerCase().includes(search.toLowerCase()))
        .map((o) => (
          <Checkbox
            key={o.value}
            label={o.label}
            checked={value.includes(o.value)}
            disabled={disabled || o.disabled}
            onChange={(checked) =>
              onChange(checked ? [...value, o.value] : value.filter((v) => v !== o.value))
            }
          />
        ))}
    </Box>
  );
}
