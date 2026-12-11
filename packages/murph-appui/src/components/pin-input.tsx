import React from 'react';
import { Input, type InputProps, Checkbox } from './forms.js';
export interface PinInputProps {
  label?: string;
  length?: number;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}
export function PinInput({
  label = 'Verification code',
  length = 6,
  value,
  onChange,
  disabled,
}: PinInputProps) {
  const size = Math.max(1, Math.min(12, Math.floor(length) || 6));
  return (
    <Input
      label={label}
      value={value}
      keyboardType="number-pad"
      textContentType="oneTimeCode"
      maxLength={size}
      editable={!disabled}
      onChangeText={(s) => onChange(s.replace(/\D/g, '').slice(0, size))}
    />
  );
}
