import React from 'react';
import { Pressable } from 'react-native';
import { Box, Stack, Typography } from './primitives.js';
import { useAppTheme } from '../core/theme.js';
export interface IconButtonProps {
  label: string;
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
}
export function IconButton({ label, children, onPress, disabled }: IconButtonProps) {
  const { theme } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 44,
        minWidth: 44,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.background.paper,
        borderRadius: theme.shape.borderRadius,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {typeof children === 'string' ? <Typography>{children}</Typography> : children}
    </Pressable>
  );
}
