export const routes = [
  {
    "id": "Welcome",
    "title": "Welcome",
    "access": "public"
  },
  {
    "id": "SignIn",
    "title": "Sign in",
    "access": "public"
  },
  {
    "id": "Help",
    "title": "Help and FAQ",
    "access": "public"
  },
  {
    "id": "About",
    "title": "About this app",
    "access": "public"
  },
  {
    "id": "Privacy",
    "title": "Privacy and consent",
    "access": "public"
  },
  {
    "id": "Home",
    "title": "Home",
    "access": "private"
  },
  {
    "id": "Dashboard",
    "title": "Dashboard",
    "access": "private"
  },
  {
    "id": "Tasks",
    "title": "Tasks",
    "access": "private"
  },
  {
    "id": "CreateTask",
    "title": "Create task",
    "access": "private"
  },
  {
    "id": "Search",
    "title": "Search",
    "access": "private"
  },
  {
    "id": "Offline",
    "title": "Offline queue",
    "access": "private"
  },
  {
    "id": "Inbox",
    "title": "Notification inbox",
    "access": "private"
  },
  {
    "id": "Push",
    "title": "Push simulator",
    "access": "private"
  },
  {
    "id": "Profile",
    "title": "Profile",
    "access": "private"
  },
  {
    "id": "EditProfile",
    "title": "Edit profile",
    "access": "private"
  },
  {
    "id": "Settings",
    "title": "Settings",
    "access": "private"
  },
  {
    "id": "Appearance",
    "title": "Appearance",
    "access": "private"
  },
  {
    "id": "Language",
    "title": "Language",
    "access": "private"
  },
  {
    "id": "Accessibility",
    "title": "Accessibility",
    "access": "private"
  },
  {
    "id": "Security",
    "title": "Security",
    "access": "private"
  },
  {
    "id": "Permissions",
    "title": "Permissions",
    "access": "private"
  },
  {
    "id": "Billing",
    "title": "Plans and billing",
    "access": "private"
  },
  {
    "id": "Usage",
    "title": "Usage",
    "access": "private"
  },
  {
    "id": "FeatureFlags",
    "title": "Feature flags",
    "access": "private"
  },
  {
    "id": "Diagnostics",
    "title": "Diagnostics",
    "access": "private"
  },
  {
    "id": "Support",
    "title": "Support",
    "access": "private"
  },
  {
    "id": "Feedback",
    "title": "Feedback",
    "access": "private"
  }
];

export const defaults = {
  theme: 'system',
  language: 'en',
  largeText: false,
  analytics: false,
  notifications: false,
  experimental: false,
};

export function normalizePreferences(value) {
  const result = { ...defaults };
  if (!value || typeof value !== 'object') return result;
  if (['system', 'light', 'dark'].includes(value.theme)) result.theme = value.theme;
  if (['en', 'hi'].includes(value.language)) result.language = value.language;
  for (const key of ['largeText', 'analytics', 'notifications', 'experimental'])
    if (typeof value[key] === 'boolean') result[key] = value[key];
  return result;
}

export function selectRoutes(authenticated) {
  return routes.filter((route) => route.access === 'public' || authenticated);
}

export function searchTasks(records, query) {
  const term = query.trim().toLowerCase();
  return records.filter((record) => String(record.result?.task ?? '').toLowerCase().includes(term));
}

export function mockSubscription(current, action) {
  if (action === 'subscribe') return { plan: 'pro', simulated: true };
  if (action === 'cancel') return { plan: 'free', simulated: true };
  if (action === 'restore') return { ...current, simulated: true };
  throw new Error('Unknown mock billing action');
}
