import React, { useState } from 'react';
import {
  View,
  TextInput,
  Pressable,
  Switch as RNSwitch,
  Modal as RNModal,
  ScrollView,
  type TextInputProps,
  type StyleProp,
  type ViewStyle,
  type TextStyle,
  type ViewProps,
  type SwitchProps,
} from 'react-native';
import { spacingPx } from '@saplings/uikit/core';
import { useAppTheme } from '../core/theme.js';
import { Typography, Stack, Box } from './primitives.js';
export interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  containerStyle?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  helperTextStyle?: StyleProp<TextStyle>;
  required?: boolean;
  showCount?: boolean;
  onClear?: () => void;
}
export function Input({
  label,
  error,
  helperText,
  containerStyle,
  labelStyle,
  helperTextStyle,
  required,
  showCount = false,
  onClear,
  style,
  editable = true,
  ...rest
}: InputProps) {
  const { theme, componentStyles } = useAppTheme();
  const generated = React.useId();
  const id = rest.nativeID ?? generated;
  const [count, setCount] = useState(String(rest.defaultValue ?? '').length);
  return (
    <View style={[componentStyles.input?.container, containerStyle]}>
      {label ? (
        <Typography
          variant="subtitle2"
          nativeID={`${id}-label`}
          style={[componentStyles.input?.label, labelStyle]}
        >
          {label}
          {required ? ' *' : ''}
        </Typography>
      ) : null}
      <TextInput
        {...rest}
        nativeID={id}
        onChangeText={(value) => {
          setCount(value.length);
          rest.onChangeText?.(value);
        }}
        editable={editable}
        accessibilityLabel={rest.accessibilityLabel ?? label}
        accessibilityLabelledBy={label ? `${id}-label` : rest.accessibilityLabelledBy}
        accessibilityHint={rest.accessibilityHint ?? error ?? helperText}
        accessibilityState={{ disabled: !editable }}
        style={[
          {
            borderWidth: 1,
            borderColor: error ? theme.colors.error[500] : theme.colors.neutral[300],
            borderRadius: theme.shape.borderRadius,
            minHeight: 44,
            paddingHorizontal: 12,
            color: theme.colors.text.primary,
            backgroundColor: theme.colors.background.paper,
          },
          componentStyles.input?.root,
          style,
        ]}
      />
      {error ? (
        <Typography
          color="error"
          variant="caption"
          accessibilityRole="alert"
          style={[componentStyles.input?.helperText, helperTextStyle]}
        >
          {error}
        </Typography>
      ) : helperText ? (
        <Typography
          color="muted"
          variant="caption"
          style={[componentStyles.input?.helperText, helperTextStyle]}
        >
          {helperText}
        </Typography>
      ) : null}
      {showCount && (
        <Typography variant="caption">
          {rest.value !== undefined ? rest.value.length : count}
          {rest.maxLength !== undefined ? ' / ' + rest.maxLength : ''}
        </Typography>
      )}
      {onClear && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear input"
          disabled={!editable}
          onPress={onClear}
        >
          <Typography>Clear</Typography>
        </Pressable>
      )}
    </View>
  );
}
export function Textarea(props: InputProps) {
  return (
    <Input
      {...props}
      multiline
      textAlignVertical="top"
      style={[{ minHeight: 96, paddingTop: 12 }, props.style]}
    />
  );
}
export interface CheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onChange?: (value: boolean) => void;
  label: string;
  disabled?: boolean;
  accessibilityLabel?: string;
}
export function Checkbox({
  checked,
  indeterminate = false,
  onChange,
  label,
  disabled = false,
  accessibilityLabel,
}: CheckboxProps) {
  const { theme } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: indeterminate ? 'mixed' : checked, disabled }}
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={() => onChange?.(!checked)}
      style={{
        flexDirection: 'row',
        gap: 10,
        minHeight: 44,
        alignItems: 'center',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 4,
          borderWidth: 2,
          borderColor: theme.colors.primary[500],
          backgroundColor: checked || indeterminate ? theme.colors.primary[500] : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked || indeterminate ? (
          <Typography style={{ color: '#ffffff', fontSize: 16 }}>
            {indeterminate ? '−' : '✓'}
          </Typography>
        ) : null}
      </View>
      <Typography>{label}</Typography>
    </Pressable>
  );
}
export interface RadioProps {
  selected: boolean;
  onChange?: () => void;
  label: string;
  disabled?: boolean;
}
export function Radio({ selected, onChange, label, disabled = false }: RadioProps) {
  const { theme } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onChange}
      style={{
        minHeight: 44,
        flexDirection: 'row',
        gap: 10,
        alignItems: 'center',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          borderWidth: 2,
          borderColor: theme.colors.primary[500],
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        {selected ? (
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: theme.colors.primary[500],
            }}
          />
        ) : null}
      </View>
      <Typography>{label}</Typography>
    </Pressable>
  );
}
export interface RadioGroupProps<T extends string> {
  value: T;
  options: readonly { label: string; value: T; disabled?: boolean }[];
  onChange: (value: T) => void;
  label?: string;
  error?: string;
  helperText?: string;
}
export function RadioGroup<T extends string>({
  value,
  options,
  onChange,
  label,
  error,
  helperText,
}: RadioGroupProps<T>) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      {label && <Typography variant="subtitle2">{label}</Typography>}
      {options.map((item) => (
        <Radio
          key={item.value}
          label={item.label}
          selected={value === item.value}
          disabled={item.disabled}
          onChange={() => onChange(item.value)}
        />
      ))}
      {(error || helperText) && (
        <Typography
          color={error ? 'error' : 'muted'}
          accessibilityRole={error ? 'alert' : undefined}
        >
          {error || helperText}
        </Typography>
      )}
    </View>
  );
}
export interface ToggleProps extends Omit<SwitchProps, 'value' | 'onValueChange' | 'onChange'> {
  checked: boolean;
  onChange?: (value: boolean) => void;
  label?: string;
}
export function Switch({ checked, onChange, label, ...rest }: ToggleProps) {
  const { theme } = useAppTheme();
  return (
    <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {label ? <Typography>{label}</Typography> : null}
      <RNSwitch
        {...rest}
        accessibilityLabel={rest.accessibilityLabel ?? label}
        value={checked}
        onValueChange={onChange}
        trackColor={{ true: theme.colors.primary[400], false: theme.colors.neutral[300] }}
        thumbColor={checked ? theme.colors.primary[600] : theme.colors.neutral[50]}
      />
    </View>
  );
}
export interface SelectOption<T extends string> {
  label: string;
  value: T;
  disabled?: boolean;
}
export interface SelectProps<T extends string> {
  value?: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
}
/** Native Modal-backed select with explicit controlled value; no web <select> or DOM. */
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  placeholder = 'Select',
  disabled = false,
  searchable = false,
}: SelectProps<T>) {
  const { theme } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selected = options.find((o) => o.value === value);
  return (
    <View>
      {label ? <Typography variant="subtitle2">{label}</Typography> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ?? placeholder}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => {
          setSearch('');
          setOpen(true);
        }}
        style={{
          minHeight: 44,
          justifyContent: 'center',
          padding: 12,
          borderWidth: 1,
          borderRadius: theme.shape.borderRadius,
          borderColor: theme.colors.neutral[300],
        }}
      >
        <Typography>{selected?.label ?? placeholder}</Typography>
      </Pressable>
      <RNModal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          accessibilityLabel="Close selection"
          onPress={() => setOpen(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              maxHeight: '70%',
              padding: 20,
              backgroundColor: theme.colors.background.paper,
              borderTopLeftRadius: 16,
              borderTopRightRadius: 16,
            }}
          >
            <Typography variant="h6">{label ?? placeholder}</Typography>
            {searchable && <Input label="Search options" value={search} onChangeText={setSearch} />}
            <ScrollView>
              {options
                .filter(
                  (item) => !searchable || item.label.toLowerCase().includes(search.toLowerCase()),
                )
                .map((item) => (
                  <Pressable
                    key={item.value}
                    accessibilityRole="radio"
                    accessibilityLabel={item.label}
                    accessibilityState={{ checked: value === item.value, disabled: item.disabled }}
                    disabled={item.disabled}
                    onPress={() => {
                      onChange(item.value);
                      setOpen(false);
                    }}
                    style={{ padding: 12, minHeight: 44 }}
                  >
                    <Typography>{item.label}</Typography>
                  </Pressable>
                ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </RNModal>
    </View>
  );
}
export interface RatingProps {
  value: number;
  onChange?: (value: number) => void;
  max?: number;
  readonly?: boolean;
  label?: string;
}
export function Rating({
  value,
  onChange,
  max = 5,
  readonly = false,
  label = 'Rating',
}: RatingProps) {
  if (!Number.isSafeInteger(max) || max < 1 || max > 10) throw new Error('Invalid rating scale');
  const { theme } = useAppTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: 'row' }}
    >
      {Array.from({ length: max }, (_, i) => (
        <Pressable
          key={i}
          accessibilityRole="radio"
          accessibilityLabel={`${i + 1} of ${max}`}
          accessibilityState={{ checked: Math.round(value) === i + 1, disabled: readonly }}
          disabled={readonly}
          onPress={() => onChange?.(i + 1)}
          style={{ padding: 7, minHeight: 44, minWidth: 38 }}
        >
          <Typography
            style={{
              color: i < value ? theme.colors.warning[500] : theme.colors.neutral[300],
              fontSize: 24,
            }}
          >
            ★
          </Typography>
        </Pressable>
      ))}
    </View>
  );
}
