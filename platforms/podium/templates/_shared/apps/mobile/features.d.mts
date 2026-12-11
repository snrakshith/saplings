export type RouteId =
  | 'Welcome'
  | 'SignIn'
  | 'Help'
  | 'About'
  | 'Privacy'
  | 'Home'
  | 'Dashboard'
  | 'Tasks'
  | 'CreateTask'
  | 'Search'
  | 'Offline'
  | 'Inbox'
  | 'Push'
  | 'Profile'
  | 'EditProfile'
  | 'Settings'
  | 'Appearance'
  | 'Language'
  | 'Accessibility'
  | 'Security'
  | 'Permissions'
  | 'Billing'
  | 'Usage'
  | 'FeatureFlags'
  | 'Diagnostics'
  | 'Support'
  | 'Feedback';
export type Preferences = {
  theme: 'system' | 'light' | 'dark';
  language: 'en' | 'hi';
  largeText: boolean;
  analytics: boolean;
  notifications: boolean;
  experimental: boolean;
};
export const routes: readonly { id: RouteId; title: string; access: 'public' | 'private' }[];
export const defaults: Preferences;
export function normalizePreferences(value: unknown): Preferences;
export function selectRoutes(authenticated: boolean): typeof routes;
export function searchTasks<T extends { result?: { task?: string } }>(
  records: T[],
  query: string,
): T[];
export type Subscription = { plan: 'free' | 'pro'; simulated: true };
export function mockSubscription(
  current: Subscription,
  action: 'subscribe' | 'cancel' | 'restore',
): Subscription;
