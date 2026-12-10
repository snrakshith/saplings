import React from 'react';
import styled from '@emotion/styled';
import { MurphUITheme } from '../../theme/types.js';

export interface TypographyProps extends React.HTMLAttributes<HTMLElement> {
  children: React.ReactNode;
  variant?:
    | 'h1'
    | 'h2'
    | 'h3'
    | 'h4'
    | 'h5'
    | 'h6'
    | 'subtitle1'
    | 'subtitle2'
    | 'body1'
    | 'body2'
    | 'caption'
    | 'overline'
    | 'button';
  component?: keyof React.JSX.IntrinsicElements;
  color?: 'primary' | 'secondary' | 'textPrimary' | 'textSecondary' | 'error';
  align?: 'left' | 'center' | 'right' | 'justify';
  gutterBottom?: boolean;
  noWrap?: boolean;
}

const StyledTypography = styled.span<TypographyProps>`
  margin: 0;
  font-family: ${(props) => (props.theme as MurphUITheme).typography.fontFamily};

  ${(props) => {
    const theme = props.theme as MurphUITheme;
    const variant = props.variant || 'body1';
    const typography = theme.typography[variant];

    return `
      font-size: ${typography.fontSize};
      font-weight: ${typography.fontWeight};
      line-height: ${typography.lineHeight};
      letter-spacing: ${typography.letterSpacing || 'normal'};
    `;
  }}

  color: ${(props) => {
    const theme = props.theme as MurphUITheme;
    switch (props.color) {
      case 'primary':
        return theme.colors.primary[500];
      case 'secondary':
        return theme.colors.secondary[500];
      case 'textSecondary':
        return theme.colors.text.secondary;
      case 'error':
        return theme.colors.error[500];
      default:
        return theme.colors.text.primary;
    }
  }};

  text-align: ${(props) => props.align || 'left'};
  margin-bottom: ${(props) => (props.gutterBottom ? (props.theme as MurphUITheme).spacing(2) : 0)};

  ${(props) =>
    props.noWrap &&
    `
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  `}
`;

const defaultComponentMapping = {
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  h4: 'h4',
  h5: 'h5',
  h6: 'h6',
  subtitle1: 'h6',
  subtitle2: 'h6',
  body1: 'p',
  body2: 'p',
  caption: 'span',
  overline: 'span',
  button: 'span',
} as const;

export const Typography: React.FC<TypographyProps> = ({
  children,
  variant = 'body1',
  component,
  ...props
}) => {
  const Component = component || (defaultComponentMapping[variant] as any);

  return (
    <StyledTypography as={Component} variant={variant} {...props}>
      {children}
    </StyledTypography>
  );
};

Typography.displayName = 'Typography';

export function Heading({
  level = 2,
  ...props
}: Omit<TypographyProps, 'variant' | 'component'> & { level?: 1 | 2 | 3 | 4 | 5 | 6 }) {
  return <Typography {...props} variant={('h' + level) as TypographyProps['variant']} />;
}
export function Text(props: TypographyProps) {
  return <Typography {...props} />;
}
export function Code(props: TypographyProps) {
  return (
    <Typography {...props} component="code" style={{ fontFamily: 'monospace', ...props.style }} />
  );
}
