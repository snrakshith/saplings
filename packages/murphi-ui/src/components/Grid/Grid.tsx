/** @jsxImportSource @emotion/react */
import React from 'react';
import type { CSSObject } from '@emotion/react';
import { useTheme } from '../../theme/index.js';
export interface GridProps extends React.HTMLAttributes<HTMLDivElement> {
  columns?: number | { xs?: number; sm?: number; md?: number; lg?: number; xl?: number };
  gap?: number;
}
export function Grid({ columns = 2, gap = 2, style, children, ...rest }: GridProps) {
  const { theme } = useTheme();
  const count = (n: number) => Math.max(1, Math.min(24, Math.floor(n) || 1));
  const sizes = typeof columns === 'number' ? { xs: columns } : columns;
  const css: CSSObject = {
    display: 'grid',
    gap: theme.spacing(gap),
    gridTemplateColumns: 'repeat(' + count(sizes.xs ?? 1) + ', minmax(0,1fr))',
    ...Object.fromEntries(
      (['sm', 'md', 'lg', 'xl'] as const)
        .filter((k) => sizes[k] !== undefined)
        .map((k) => [
          theme.breakpoints.up(k),
          { gridTemplateColumns: 'repeat(' + count(sizes[k]!) + ', minmax(0,1fr))' },
        ]),
    ),
  };
  return (
    <div {...rest} css={css} style={style}>
      {children}
    </div>
  );
}
