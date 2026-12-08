export interface PersonalSettings {
  revision: number;
  displayName: string;
  bio: string;
  jobTitle: string;
  contactEmail: string;
  avatarColor: 'slate' | 'blue' | 'teal' | 'purple';
  theme: 'light' | 'dark';
  locale: string;
  timeZone: string;
  emailNotifications: boolean;
}

export interface PersonalSettingsView {
  settings: PersonalSettings;
  session: { expires: number; absoluteExpires: number; accessExpires: number };
}
