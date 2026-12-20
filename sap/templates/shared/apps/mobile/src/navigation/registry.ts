import { WelcomeScreen } from '../screens/welcome/WelcomeScreen';
import { SignInScreen } from '../screens/welcome/SignInScreen';
import { HelpScreen } from '../screens/support/HelpScreen';
import { AboutScreen } from '../screens/support/AboutScreen';
import { PrivacyScreen } from '../screens/settings/PrivacyScreen';
import { HomeScreen } from '../screens/home/HomeScreen';
import { DashboardScreen } from '../screens/home/DashboardScreen';
import { TasksScreen } from '../screens/tasks/TasksScreen';
import { CreateTaskScreen } from '../screens/tasks/CreateTaskScreen';
import { SearchScreen } from '../screens/tasks/SearchScreen';
import { OfflineScreen } from '../screens/tasks/OfflineScreen';
import { InboxScreen } from '../screens/notifications/InboxScreen';
import { PushScreen } from '../screens/notifications/PushScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { EditProfileScreen } from '../screens/profile/EditProfileScreen';
import { SettingsScreen } from '../screens/settings/SettingsScreen';
import { AppearanceScreen } from '../screens/settings/AppearanceScreen';
import { LanguageScreen } from '../screens/settings/LanguageScreen';
import { AccessibilityScreen } from '../screens/settings/AccessibilityScreen';
import { SecurityScreen } from '../screens/settings/SecurityScreen';
import { PermissionsScreen } from '../screens/settings/PermissionsScreen';
import { BillingScreen } from '../screens/billing/BillingScreen';
import { UsageScreen } from '../screens/billing/UsageScreen';
import { FeatureFlagsScreen } from '../screens/settings/FeatureFlagsScreen';
import { DiagnosticsScreen } from '../screens/support/DiagnosticsScreen';
import { SupportScreen } from '../screens/support/SupportScreen';
import { FeedbackScreen } from '../screens/support/FeedbackScreen';
import type { ComponentType } from 'react';
import type { ScreenProps } from './types';
import type { RouteId } from './routes';

export const screens: Record<RouteId, ComponentType<ScreenProps>> = {
  Welcome: WelcomeScreen,
  SignIn: SignInScreen,
  Help: HelpScreen,
  About: AboutScreen,
  Privacy: PrivacyScreen,
  Home: HomeScreen,
  Dashboard: DashboardScreen,
  Tasks: TasksScreen,
  CreateTask: CreateTaskScreen,
  Search: SearchScreen,
  Offline: OfflineScreen,
  Inbox: InboxScreen,
  Push: PushScreen,
  Profile: ProfileScreen,
  EditProfile: EditProfileScreen,
  Settings: SettingsScreen,
  Appearance: AppearanceScreen,
  Language: LanguageScreen,
  Accessibility: AccessibilityScreen,
  Security: SecurityScreen,
  Permissions: PermissionsScreen,
  Billing: BillingScreen,
  Usage: UsageScreen,
  FeatureFlags: FeatureFlagsScreen,
  Diagnostics: DiagnosticsScreen,
  Support: SupportScreen,
  Feedback: FeedbackScreen,
};
