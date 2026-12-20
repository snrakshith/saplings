export const routes = [
  { id: 'Welcome', title: 'Welcome', access: 'public' },
  { id: 'SignIn', title: 'Open workspace', access: 'public' },
  { id: 'Help', title: 'Help and FAQ', access: 'public' },
  { id: 'About', title: 'About this app', access: 'public' },
  { id: 'Privacy', title: 'Privacy and consent', access: 'public' },
  { id: 'Home', title: 'Home', access: 'private' },
  { id: 'Dashboard', title: 'Dashboard', access: 'private' },
  { id: 'Tasks', title: 'Tasks', access: 'private' },
  { id: 'CreateTask', title: 'Create task', access: 'private' },
  { id: 'Search', title: 'Search', access: 'private' },
  { id: 'Offline', title: 'Local storage', access: 'private' },
  { id: 'Inbox', title: 'Notification inbox', access: 'private' },
  { id: 'Push', title: 'Notifications', access: 'private' },
  { id: 'Profile', title: 'Profile', access: 'private' },
  { id: 'EditProfile', title: 'Edit profile', access: 'private' },
  { id: 'Settings', title: 'Settings', access: 'private' },
  { id: 'Appearance', title: 'Appearance', access: 'private' },
  { id: 'Language', title: 'Language', access: 'private' },
  { id: 'Accessibility', title: 'Accessibility', access: 'private' },
  { id: 'Security', title: 'Security', access: 'private' },
  { id: 'Permissions', title: 'Permissions', access: 'private' },
  { id: 'Billing', title: 'Plans and billing', access: 'private' },
  { id: 'Usage', title: 'Usage', access: 'private' },
  { id: 'FeatureFlags', title: 'Feature flags', access: 'private' },
  { id: 'Diagnostics', title: 'Diagnostics', access: 'private' },
  { id: 'Support', title: 'Support', access: 'private' },
  { id: 'Feedback', title: 'Feedback', access: 'private' },
] as const;
export type RouteId = (typeof routes)[number]['id'];
export type ParamList = Record<RouteId, undefined>;
export function visibleRoutes(open: boolean) {
  return routes.filter(({ access, id }) =>
    open ? id !== 'Welcome' && id !== 'SignIn' : access === 'public',
  );
}
