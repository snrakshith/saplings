import { lazy } from 'react';

export const routes = [
  {
    path: '/onboarding',
    label: 'Get started',
    Page: lazy(() =>
      import('../features/onboarding/Onboarding.js').then(({ Onboarding }) => ({
        default: Onboarding,
      })),
    ),
  },
  {
    path: '/',
    label: 'Home',
    Page: lazy(() => import('../features/home/Home.js').then(({ Home }) => ({ default: Home }))),
  },
  {
    path: '/dashboard',
    label: 'Capabilities',
    Page: lazy(() =>
      import('../features/dashboard/Capabilities.js').then(({ Capabilities }) => ({
        default: Capabilities,
      })),
    ),
  },
  {
    path: '/services',
    label: 'Services',
    Page: lazy(() =>
      import('../features/products/Services.js').then(({ Services }) => ({ default: Services })),
    ),
  },
  {
    path: '/providers',
    label: 'Providers',
    Page: lazy(() =>
      import('../features/providers/Providers.js').then(({ Providers }) => ({
        default: Providers,
      })),
    ),
  },
  {
    path: '/catalog',
    label: 'SDK catalog',
    Page: lazy(() =>
      import('../features/catalog/Catalog.js').then(({ Catalog }) => ({ default: Catalog })),
    ),
  },
  {
    path: '/activity',
    label: 'Activity',
    Page: lazy(() =>
      import('../features/activity/pages/ActivityPage.js').then(({ ActivityPage }) => ({
        default: ActivityPage,
      })),
    ),
  },
  {
    path: '/settings',
    label: 'Settings',
    Page: lazy(() =>
      import('../features/settings/pages/SettingsPage.js').then(({ SettingsPage }) => ({
        default: SettingsPage,
      })),
    ),
  },
  {
    path: '/login',
    label: 'Identity',
    Page: lazy(() =>
      import('../features/auth/Identity.js').then(({ Identity }) => ({ default: Identity })),
    ),
  },
];
