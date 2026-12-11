import React from 'react';
import { useTheme } from '../../theme/index.js';
export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  width?: React.CSSProperties['width'];
  height?: React.CSSProperties['height'];
  label?: string;
}
export function Skeleton({
  width = '100%',
  height = 24,
  label = 'Loading',
  style,
  ...rest
}: SkeletonProps) {
  const { theme } = useTheme();
  return (
    <div
      {...rest}
      role="status"
      aria-label={label}
      style={{
        width,
        height,
        borderRadius: theme.shape.borderRadius,
        background: theme.colors.neutral[300],
        ...style,
      }}
    />
  );
}
