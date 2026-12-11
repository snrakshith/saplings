import React from 'react';
import { View } from 'react-native';
import { Box, Stack, Typography } from './primitives.js';
import { useAppTheme } from '../core/theme.js';
export interface RadialProgressProps {
  value: number;
  size?: number;
  label?: string;
}
export function RadialProgress({ value, size = 64, label = 'Progress' }: RadialProgressProps) {
  const { theme } = useAppTheme();
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const segments = 40;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: v }}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      {Array.from({ length: segments }, (_, i) => {
        const angle = (2 * Math.PI * i) / segments;
        const r = size / 2 - 4;
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: size / 2 + Math.sin(angle) * r - 2,
              top: size / 2 - Math.cos(angle) * r - 2,
              width: 4,
              height: 4,
              borderRadius: 2,
              backgroundColor:
                i / segments < v / 100 ? theme.colors.primary[500] : theme.colors.neutral[300],
            }}
          />
        );
      })}
      <Typography variant="caption">{Math.round(v)}%</Typography>
    </View>
  );
}
