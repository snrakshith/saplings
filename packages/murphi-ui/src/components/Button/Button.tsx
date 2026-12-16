import React from 'react';
import styled from '@emotion/styled';
import { MurphUITheme } from '../../theme/types.js';
import { buttonAppearance } from '@saplings/uikit/core';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outlined' | 'text';
  size?: 'small' | 'medium' | 'large';
  fullWidth?: boolean;
  loading?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
  loadingContent?: React.ReactNode;
}

const StyledButton = styled('button', {
  shouldForwardProp: (prop: string) => !['variant', 'size', 'fullWidth', 'loading'].includes(prop),
})<ButtonProps>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  cursor: pointer;
  font-family: ${(props) => (props.theme as MurphUITheme).typography.fontFamily};
  font-size: ${(props) => {
    const theme = props.theme as MurphUITheme;
    switch (props.size) {
      case 'small':
        return '0.75rem';
      case 'large':
        return '1rem';
      default:
        return theme.typography.button.fontSize;
    }
  }};
  font-weight: ${(props) => (props.theme as MurphUITheme).typography.button.fontWeight};
  line-height: ${(props) => (props.theme as MurphUITheme).typography.button.lineHeight};
  padding: ${(props) => {
    const theme = props.theme as MurphUITheme;
    switch (props.size) {
      case 'small':
        return `${theme.spacing(1)} ${theme.spacing(2)}`;
      case 'large':
        return `${theme.spacing(1.5)} ${theme.spacing(4)}`;
      default:
        return `${theme.spacing(1)} ${theme.spacing(3)}`;
    }
  }};
  border-radius: ${(props) => `${(props.theme as MurphUITheme).shape.borderRadius}px`};
  width: ${(props) => (props.fullWidth ? '100%' : 'auto')};
  gap: 8px;
  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }
  transition: all 0.2s ease-in-out;
  opacity: ${(props) => (props.disabled || props.loading ? 0.6 : 1)};
  pointer-events: ${(props) => (props.disabled || props.loading ? 'none' : 'auto')};

  ${(props) => {
    const theme = props.theme as MurphUITheme;
    const style = buttonAppearance(theme, props.variant);
    return `background-color: ${style.backgroundColor}; color: ${style.color}; border: ${style.borderWidth}px solid ${style.borderColor};
      &:hover { background-color: ${style.hoverColor}; }`;
  }}
`;

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      startIcon,
      endIcon,
      loadingContent = 'Loading...',
      variant = 'primary',
      size = 'medium',
      fullWidth = false,
      loading = false,
      disabled = false,
      ...props
    },
    ref,
  ) => {
    return (
      <StyledButton
        ref={ref}
        variant={variant}
        size={size}
        fullWidth={fullWidth}
        loading={loading}
        {...props}
        disabled={disabled || loading}
        aria-busy={loading || props['aria-busy']}
      >
        {loading ? (
          loadingContent
        ) : (
          <>
            {startIcon}
            {children}
            {endIcon}
          </>
        )}
      </StyledButton>
    );
  },
);

Button.displayName = 'Button';
