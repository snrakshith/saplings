import { createDeepLinkResolver } from '@saplings/uikit/client';
import type { RouteId } from './routes';

// Replace with an owned HTTPS domain and configure native associated domains/app links.
export const resolveAppLink = createDeepLinkResolver<RouteId>({
  origin: 'https://app.example.invalid',
  routes: {
    '/help': { route: 'Help' },
    '/privacy': { route: 'Privacy' },
    '/about': { route: 'About' },
    '/tasks': { route: 'Tasks', requiresSession: true },
    '/settings': { route: 'Settings', requiresSession: true },
  },
});
