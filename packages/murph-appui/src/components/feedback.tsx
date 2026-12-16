import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text as RNText,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
  type TextStyle,
  type ViewProps,
} from 'react-native';
import {
  getSemanticColors,
  spacingPx,
  toNativeTypography,
  buttonAppearance,
  controlMetrics,
  clampProgress,
  type ButtonVariant,
  type ComponentSize,
  type SemanticTone,
} from '@saplings/uikit/core';
import { useAppTheme } from '../core/theme.js';
import { Box, Typography } from './primitives.js';
export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  children: string;
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
  loadingContent?: string;
  variant?: ButtonVariant;
  size?: ComponentSize;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  labelStyle?: StyleProp<TextStyle>;
}
export function Button({
  children,
  startIcon,
  endIcon,
  loadingContent,
  variant = 'primary',
  size = 'medium',
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  accessibilityLabel,
  labelStyle,
  ...rest
}: ButtonProps) {
  const { theme, componentStyles } = useAppTheme();
  const c = getSemanticColors(theme);
  const appearance = buttonAppearance(theme, variant);
  const solid = variant === 'primary' || variant === 'secondary';
  const brand = variant === 'secondary' ? c.secondary : c.primary;
  const dims = controlMetrics(size, theme.density);
  const inactive = disabled || loading;
  return (
    <Pressable
      {...rest}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      style={({ pressed }) => [
        {
          minHeight: dims.minHeight,
          paddingHorizontal: dims.paddingHorizontal,
          borderRadius: theme.shape.borderRadius,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          backgroundColor: appearance.backgroundColor,
          borderWidth: appearance.borderWidth,
          borderColor: appearance.borderColor,
          opacity: inactive ? 0.5 : pressed ? 0.8 : 1,
          ...(fullWidth ? { width: '100%' } : {}),
        },
        componentStyles.button?.root,
        style,
        inactive ? { opacity: 0.5 } : undefined,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={solid ? '#ffffff' : brand} size="small" />
      ) : (
        (startIcon ?? null)
      )}
      <RNText
        style={[
          { ...toNativeTypography('button'), color: appearance.color, fontWeight: '600' },
          componentStyles.button?.label,
          labelStyle,
        ]}
      >
        {loading && loadingContent !== undefined ? loadingContent : children}
      </RNText>
      {!loading && endIcon}
    </Pressable>
  );
}
export interface BadgeProps extends ViewProps {
  children: React.ReactNode;
  tone?: SemanticTone;
}
export function Badge({ children, tone = 'primary', style, ...rest }: BadgeProps) {
  const { theme } = useAppTheme(),
    c = getSemanticColors(theme);
  const color = c[tone === 'neutral' ? 'textMuted' : tone];
  return (
    <View
      {...rest}
      style={[
        {
          alignSelf: 'flex-start',
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 4,
          backgroundColor: theme.colors.neutral[100],
          borderColor: color,
          borderWidth: 1,
        },
        style,
      ]}
    >
      <RNText style={{ color, fontSize: 12, fontWeight: '600' }}>{children}</RNText>
    </View>
  );
}
export interface AlertProps extends ViewProps {
  title?: string;
  children?: React.ReactNode;
  tone?: 'info' | 'success' | 'warning' | 'error';
}
export function Alert({ title, children, tone = 'info', style, ...rest }: AlertProps) {
  const { theme } = useAppTheme(),
    c = getSemanticColors(theme);
  return (
    <View
      {...rest}
      accessibilityRole="alert"
      style={[
        {
          padding: spacingPx(2, theme.density),
          borderRadius: theme.shape.borderRadius,
          borderLeftWidth: 4,
          borderLeftColor: c[tone],
          backgroundColor: c.surface,
        },
        style,
      ]}
    >
      {title ? <Typography variant="subtitle1">{title}</Typography> : null}
      <Typography variant="body2">{children}</Typography>
    </View>
  );
}
export interface SpinnerProps {
  size?: 'small' | 'large';
  color?: string;
  label?: string;
}
export function Spinner({ size = 'small', color, label = 'Loading' }: SpinnerProps) {
  const { theme } = useAppTheme();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator size={size} color={color ?? theme.colors.primary[500]} />
    </View>
  );
}
export interface ProgressProps {
  value: number;
  max?: number;
  label?: string;
  style?: StyleProp<ViewStyle>;
}
export function Progress({ value, max = 100, label = 'Progress', style }: ProgressProps) {
  const { theme } = useAppTheme();
  const { now, percent } = clampProgress(value, max);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max, now }}
      style={[
        {
          height: 8,
          borderRadius: 4,
          backgroundColor: theme.colors.neutral[200],
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <View
        style={{ height: '100%', width: `${percent}%`, backgroundColor: theme.colors.primary[500] }}
      />
    </View>
  );
}
export interface TagProps {
  children: React.ReactNode;
  onRemove?: () => void;
  disabled?: boolean;
}
export function Tag({ children, onRemove, disabled = false }: TagProps) {
  return (
    <Box background="surface" radius={8} padding={1}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Typography variant="body2">{children}</Typography>
        {onRemove ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove tag"
            disabled={disabled}
            onPress={onRemove}
          >
            <Typography>×</Typography>
          </Pressable>
        ) : null}
      </View>
    </Box>
  );
}
