export type Priority = 'low' | 'medium' | 'high';
export type Plan = 'free' | 'pro';
export interface Preferences {
  theme: 'system' | 'light' | 'dark';
  language: 'en' | 'hi';
  largeText: boolean;
  analytics: boolean;
  notifications: boolean;
  experimental: boolean;
}
export interface Task {
  id: string;
  title: string;
  priority: Priority;
  completed: boolean;
}
export interface Notice {
  id: string;
  title: string;
  body: string;
  read: boolean;
}
export interface WorkspaceData {
  version: 1;
  rollout: { enabled: boolean; percentage: number; minimumVersion: string };
  profile: { name: string; workspace: string; role: string };
  tasks: Task[];
  notifications: Notice[];
  preferences: Preferences;
  plan: Plan;
  deviceRegistered: boolean;
  feedback: { id: string; message: string }[];
  plans: { id: Plan; name: string; description: string }[];
  faq: { question: string; answer: string }[];
}
