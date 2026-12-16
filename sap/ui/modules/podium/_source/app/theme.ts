import type { CSSProperties } from 'react';
import { createTheme, cssVariables, primaryColors, radius } from '@saplings/uikit/core';

export const themeOverrides = { primary: primaryColors[700] };
export function tokensFor(mode: 'light' | 'dark') {
  const theme = createTheme(mode, themeOverrides);
  return {
    ...cssVariables(theme),
    '--corner': radius.lg + 'px',
    '--font': theme.typography.fontFamily,
  } as CSSProperties;
}
export const tokens = tokensFor('light');
