import React, { forwardRef } from 'react';
import styled from '@emotion/styled';
import { MurphUITheme } from '../../theme/types.js';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helperText?: string;
  fullWidth?: boolean;
  minRows?: number;
  maxRows?: number;
  showCount?: boolean;
  autoResize?: boolean;
}

const TextareaWrapper = styled.div<{ fullWidth?: boolean }>`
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

const StyledTextarea = styled.textarea<{ hasError?: boolean }>`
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
  resize: vertical;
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

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      label,
      error,
      helperText,
      fullWidth = false,
      minRows = 3,
      maxRows,
      rows,
      showCount = false,
      autoResize = false,
      id,
      onChange,
      ...props
    },
    ref,
  ) => {
    const generated = React.useId();
    const field = id ?? generated;
    const local = React.useRef<HTMLTextAreaElement>(null);
    const [count, setCount] = React.useState(String(props.defaultValue ?? '').length);
    const resize = React.useCallback(() => {
      const el = local.current;
      if (!el || !autoResize) return;
      const cs = getComputedStyle(el);
      const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
      const inset =
        parseFloat(cs.paddingTop) +
        parseFloat(cs.paddingBottom) +
        parseFloat(cs.borderTopWidth) +
        parseFloat(cs.borderBottomWidth);
      el.style.height = 'auto';
      el.style.height =
        Math.min(
          maxRows ? line * maxRows + inset : Infinity,
          Math.max(
            line * (rows ?? minRows) + inset,
            el.scrollHeight + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth),
          ),
        ) + 'px';
    }, [autoResize, maxRows, minRows, rows]);
    React.useEffect(resize, [resize, props.value]);
    const help = error || helperText;
    const described =
      [
        props['aria-describedby'],
        help ? field + '-help' : undefined,
        showCount ? field + '-count' : undefined,
      ]
        .filter(Boolean)
        .join(' ') || undefined;
    return (
      <TextareaWrapper fullWidth={fullWidth}>
        {label && <Label htmlFor={field}>{label}</Label>}
        <StyledTextarea
          {...props}
          ref={(node) => {
            local.current = node;
            if (typeof ref === 'function') ref(node);
            else if (ref) ref.current = node;
          }}
          id={field}
          aria-invalid={error ? true : props['aria-invalid']}
          aria-describedby={described}
          hasError={!!error}
          rows={rows || minRows}
          onChange={(e) => {
            setCount(e.target.value.length);
            resize();
            onChange?.(e);
          }}
        />
        {help && (
          <HelperText id={field + '-help'} isError={!!error}>
            {help}
          </HelperText>
        )}
        {showCount && (
          <span id={field + '-count'}>
            {props.value !== undefined ? String(props.value).length : count}
            {props.maxLength !== undefined ? ' / ' + props.maxLength : ''}
          </span>
        )}
      </TextareaWrapper>
    );
  },
);

Textarea.displayName = 'Textarea';
