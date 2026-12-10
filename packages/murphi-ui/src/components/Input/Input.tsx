import React, { forwardRef, useId } from 'react';
import styled from '@emotion/styled';
import { MurphUITheme } from '../../theme/types.js';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  fullWidth?: boolean;
  startAdornment?: React.ReactNode;
  endAdornment?: React.ReactNode;
  showCount?: boolean;
  onClear?: () => void;
}

const InputWrapper = styled.div<{ fullWidth?: boolean }>`
  display: inline-flex;
  flex-direction: column;
  width: ${(props) => (props.fullWidth ? '100%' : 'auto')};
  gap: ${(props) => (props.theme as MurphUITheme).spacing(0.5)};
`;

const Label = styled.label`
  font-size: ${(props) => (props.theme as MurphUITheme).typography.body2.fontSize};
  font-weight: ${(props) => (props.theme as MurphUITheme).typography.subtitle2.fontWeight};
  color: ${(props) => (props.theme as MurphUITheme).colors.text.primary};
  margin-bottom: ${(props) => (props.theme as MurphUITheme).spacing(0.5)};
`;

const InputContainer = styled.div`
  display: flex;
  align-items: center;
  position: relative;
`;

const StyledInput = styled.input<{ hasError?: boolean }>`
  width: 100%;
  padding: ${(props) => `${(props.theme as MurphUITheme).spacing(1)} ${(props.theme as MurphUITheme).spacing(1.5)}`};
  font-family: ${(props) => (props.theme as MurphUITheme).typography.fontFamily};
  font-size: ${(props) => (props.theme as MurphUITheme).typography.body1.fontSize};
  color: ${(props) => (props.theme as MurphUITheme).colors.text.primary};
  background-color: ${(props) => (props.theme as MurphUITheme).colors.background.paper};
  border: 1px solid
    ${(props) =>
      props.hasError
        ? (props.theme as MurphUITheme).colors.error[500]
        : (props.theme as MurphUITheme).colors.neutral[300]};
  border-radius: ${(props) => `${(props.theme as MurphUITheme).shape.borderRadius}px`};
  outline: none;
  transition: border-color 0.2s ease-in-out;

  &:focus {
    border-color: ${(props) =>
      props.hasError
        ? (props.theme as MurphUITheme).colors.error[500]
        : (props.theme as MurphUITheme).colors.primary[500]};
  }

  &:disabled {
    background-color: ${(props) => (props.theme as MurphUITheme).colors.neutral[100]};
    color: ${(props) => (props.theme as MurphUITheme).colors.text.disabled};
    cursor: not-allowed;
  }

  &::placeholder {
    color: ${(props) => (props.theme as MurphUITheme).colors.text.disabled};
  }
`;

const HelperText = styled.span<{ isError?: boolean }>`
  font-size: ${(props) => (props.theme as MurphUITheme).typography.caption.fontSize};
  color: ${(props) =>
    props.isError
      ? (props.theme as MurphUITheme).colors.error[500]
      : (props.theme as MurphUITheme).colors.text.secondary};
  margin-top: ${(props) => (props.theme as MurphUITheme).spacing(0.5)};
`;

const Adornment = styled.div`
  display: flex;
  align-items: center;
  padding: 0 ${(props) => (props.theme as MurphUITheme).spacing(1)};
  color: ${(props) => (props.theme as MurphUITheme).colors.text.secondary};
`;

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      helperText,
      fullWidth = false,
      startAdornment,
      endAdornment,
      showCount = false,
      onClear,
      id,
      onChange,
      ...props
    },
    ref,
  ) => {
    const generated = useId();
    const [count, setCount] = React.useState(String(props.defaultValue ?? '').length);
    const inputId = id ?? generated;
    const helpId = inputId + '-help';
    const describedBy =
      [
        props['aria-describedby'],
        error || helperText ? helpId : undefined,
        showCount ? inputId + '-count' : undefined,
      ]
        .filter(Boolean)
        .join(' ') || undefined;
    return (
      <InputWrapper fullWidth={fullWidth}>
        {label && <Label htmlFor={inputId}>{label}</Label>}
        <InputContainer>
          {startAdornment && <Adornment>{startAdornment}</Adornment>}
          <StyledInput
            ref={ref}
            hasError={!!error}
            {...props}
            id={inputId}
            onChange={(e) => {
              setCount(e.target.value.length);
              onChange?.(e);
            }}
            aria-describedby={describedBy}
            aria-invalid={error ? true : props['aria-invalid']}
          />
          {endAdornment && <Adornment>{endAdornment}</Adornment>}
          {onClear && (
            <button
              type="button"
              aria-label="Clear input"
              disabled={props.disabled || props.readOnly}
              onClick={onClear}
            >
              ×
            </button>
          )}
        </InputContainer>
        {(error || helperText) && (
          <HelperText id={helpId} isError={!!error}>
            {error || helperText}
          </HelperText>
        )}
        {showCount && (
          <span id={inputId + '-count'}>
            {props.value !== undefined ? String(props.value).length : count}
            {props.maxLength !== undefined ? ' / ' + props.maxLength : ''}
          </span>
        )}
      </InputWrapper>
    );
  },
);

Input.displayName = 'Input';
