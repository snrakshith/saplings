import React from 'react';
import { Input } from '../Input/index.js';
export interface TimePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
}
export function TimePicker({ label, value, onChange, min, max, disabled }: TimePickerProps) {
  return (
    <Input
      label={label}
      type="time"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      min={min}
      max={max}
      disabled={disabled}
    />
  );
}
