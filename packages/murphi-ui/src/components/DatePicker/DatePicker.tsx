import React from 'react';
import { Input } from '../Input/index.js';
export interface DatePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
}
export function DatePicker({ label, value, onChange, min, max, disabled }: DatePickerProps) {
  return (
    <Input
      label={label}
      type="date"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      min={min}
      max={max}
      disabled={disabled}
    />
  );
}
