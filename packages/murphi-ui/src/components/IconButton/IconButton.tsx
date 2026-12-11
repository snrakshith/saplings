import React from 'react';
import { Button } from '../Button/index.js';
export interface IconButtonProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'children'
> {
  label: string;
  children: React.ReactNode;
}
export function IconButton({ label, children, ...rest }: IconButtonProps) {
  return (
    <Button {...rest} aria-label={label}>
      {children}
    </Button>
  );
}
