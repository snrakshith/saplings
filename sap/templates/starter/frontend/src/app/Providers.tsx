import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionProvider } from '../core/session.js';
import { LocaleProvider } from '../core/locale.js';
import { MurphiThemeProvider } from '@saplings/murphi-ui';
import { primaryColors } from '@saplings/uikit/core';
import { readColorMode } from '../features/settings/appearance.js';
import { ErrorBoundary } from './ErrorBoundary.js';
import { dashboardProfile } from '../features/category/dashboard-profile.js';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 10000, refetchOnWindowFocus: false } },
});
const overrides = { primary: dashboardProfile?.primary ?? primaryColors[700] };
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      <MurphiThemeProvider defaultMode={readColorMode()} overrides={overrides}>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <LocaleProvider>
              <SessionProvider>{children}</SessionProvider>
            </LocaleProvider>
          </BrowserRouter>
        </QueryClientProvider>
      </MurphiThemeProvider>
    </ErrorBoundary>
  );
}
