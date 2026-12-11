import { Suspense, useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout.js';
import { Providers } from './Providers.js';
import { ErrorBoundary } from './ErrorBoundary.js';
import { routes } from './routes.js';

function ApplicationRoutes() {
  const path = useLocation().pathname.replace(/\/+$/, '') || '/';
  const route = routes.find((item) => item.path === path);
  useEffect(() => {
    document.title = (route?.label ?? 'Page not found') + ' · Saplings Starter';
  }, [route]);
  return (
    <AppLayout currentPath={path}>
      <ErrorBoundary key={path}>
        <Suspense fallback={<p role="status">Loading page…</p>}>
          <Routes>
            {routes.map(({ path, Page }) => (
              <Route key={path} path={path} element={<Page />} />
            ))}
            <Route
              path="*"
              element={
                <>
                  <h1>Page not found</h1>
                  <Link to="/">Return home</Link>
                </>
              }
            />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </AppLayout>
  );
}
export function App() {
  return (
    <Providers>
      <ApplicationRoutes />
    </Providers>
  );
}
