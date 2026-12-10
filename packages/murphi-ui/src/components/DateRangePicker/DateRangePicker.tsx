import React from 'react';
import { DatePicker } from '../DatePicker/index.js';
export interface DateRangePickerProps {
  value: { start: string; end: string };
  onChange: (value: { start: string; end: string }) => void;
  label?: string;
}
export function DateRangePicker({ value, onChange, label = 'Date range' }: DateRangePickerProps) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <DatePicker
        label="Start"
        value={value.start}
        max={value.end || undefined}
        onChange={(start) =>
          onChange({ start, end: value.end && start > value.end ? '' : value.end })
        }
      />
      <DatePicker
        label="End"
        value={value.end}
        min={value.start || undefined}
        onChange={(end) => {
          if (!end || !value.start || end >= value.start) onChange({ ...value, end });
        }}
      />
    </fieldset>
  );
}
