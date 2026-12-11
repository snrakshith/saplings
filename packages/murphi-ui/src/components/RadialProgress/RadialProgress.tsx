import React from 'react';
import { useTheme } from '../../theme/index.js';
export interface RadialProgressProps {
  value: number;
  size?: number;
  label?: string;
}
export function RadialProgress({ value, size = 64, label = 'Progress' }: RadialProgressProps) {
  const { theme } = useTheme();
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v}
    >
      <circle
        cx={20}
        cy={20}
        r={16}
        stroke={theme.colors.neutral[300]}
        strokeWidth={4}
        fill="none"
      />
      <circle
        cx={20}
        cy={20}
        r={16}
        stroke={theme.colors.primary[500]}
        strokeWidth={4}
        fill="none"
        pathLength={100}
        strokeDasharray={v + ' 100'}
        transform="rotate(-90 20 20)"
      />
      <text x={20} y={22} textAnchor="middle" fontSize={9} fill={theme.colors.text.primary}>
        {Math.round(v)}%
      </text>
    </svg>
  );
}
