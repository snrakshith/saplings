import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { MurphiThemeProvider } from '@saplings/murphi-ui';
import { primaryColors } from '@saplings/ui-core';
import { readColorMode } from '../features/settings/appearance.js';
import { ErrorBoundary } from './ErrorBoundary.js';

const overrides = { primary: primaryColors[700] };
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      <MurphiThemeProvider defaultMode={readColorMode()} overrides={overrides}>
        <BrowserRouter>{children}</BrowserRouter>
      </MurphiThemeProvider>
    </ErrorBoundary>
  );
}
