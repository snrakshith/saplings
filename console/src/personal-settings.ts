export interface PersonalSettings {
  revision: number;
  displayName: string;
  bio: string;
  theme: 'light' | 'dark';
  locale: string;
  timeZone: string;
  emailNotifications: boolean;
}

export interface PersonalSettingsView {
  settings: PersonalSettings;
  session: { expires: number; absoluteExpires: number; accessExpires: number };
}
