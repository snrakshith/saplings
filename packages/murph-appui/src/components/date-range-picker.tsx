import React from 'react';
import { Box, Stack, Typography } from './primitives.js';
import { DatePicker } from './date-picker.js';
export interface DateRangePickerProps {
  value: { start: string; end: string };
  onChange: (value: { start: string; end: string }) => void;
  label?: string;
}
export function DateRangePicker({ value, onChange, label = 'Date range' }: DateRangePickerProps) {
  return (
    <Box gap={1}>
      <Typography>{label}</Typography>
      <DatePicker
        label="Start"
        value={value.start}
        max={value.end || undefined}
        onChange={(start) => onChange({ ...value, start })}
      />
      <DatePicker
        label="End"
        value={value.end}
        min={value.start || undefined}
        onChange={(end) => onChange({ ...value, end })}
      />
      {value.start && value.end && value.start > value.end ? (
        <Typography color="error">End must not precede start</Typography>
      ) : null}
    </Box>
  );
}
