import React from 'react';
import { Input } from '../Input/index.js';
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
    <div style={{ display: 'flex', alignItems: 'end', gap: 4 }}>
      <button
        type="button"
        aria-label="Decrease"
        disabled={disabled || (value !== null && min !== undefined && value <= min)}
        onClick={() => update((value ?? 0) - step)}
      >
        −
      </button>
      <Input
        label={label}
        type="number"
        value={value ?? ''}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === '' ? null : e.target.valueAsNumber)}
      />
      <button
        type="button"
        aria-label="Increase"
        disabled={disabled || (value !== null && max !== undefined && value >= max)}
        onClick={() => update((value ?? 0) + step)}
      >
        +
      </button>
    </div>
  );
}
