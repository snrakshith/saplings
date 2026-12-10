import React from 'react';
import { View } from 'react-native';
import { useAppTheme } from '../core/theme.js';
export interface SkeletonProps {
  width?: number | '100%';
  height?: number;
  label?: string;
}
export function Skeleton({ width = '100%', height = 24, label = 'Loading' }: SkeletonProps) {
  const { theme } = useAppTheme();
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={{
        width,
        height,
        borderRadius: theme.shape.borderRadius,
        backgroundColor: theme.colors.neutral[300],
      }}
    />
  );
}
