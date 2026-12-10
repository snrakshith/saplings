import React from 'react';
import styled from '@emotion/styled';
import { MurphUITheme } from '../../theme/types.js';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  elevation?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  variant?: 'outlined' | 'elevated';
  padding?: number;
}

const StyledCard = styled.div<CardProps>`
  background-color: ${(props) => (props.theme as MurphUITheme).colors.background.paper};
  border-radius: ${(props) => `${(props.theme as MurphUITheme).shape.borderRadius}px`};
  padding: ${(props) =>
    props.padding !== undefined
      ? (props.theme as MurphUITheme).spacing(props.padding)
      : (props.theme as MurphUITheme).spacing(2)};

  ${(props) => {
    const theme = props.theme as MurphUITheme;
    if (props.variant === 'outlined') {
      return `
        border: 1px solid ${theme.colors.neutral[200]};
      `;
    }
    const elevation = props.elevation ?? 1;
    return `
      box-shadow: ${theme.shadows[elevation]};
    `;
  }}
`;

export const Card: React.FC<CardProps> = ({
  children,
  elevation = 1,
  variant = 'elevated',
  padding,
  ...props
}) => {
  return (
    <StyledCard elevation={elevation} variant={variant} padding={padding} {...props}>
      {children}
    </StyledCard>
  );
};

Card.displayName = 'Card';

export const CardHeader = styled.header`
  padding: 12px 0;
`;
export const CardBody = styled.div`
  min-width: 0;
`;
export const CardFooter = styled.footer`
  padding: 12px 0;
`;
export const CardActions = styled.div`
  display: flex;
  gap: 8px;
  justify-content: flex-end;
`;
