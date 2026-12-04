import { WelcomeScreen } from '../screens/WelcomeScreen';
import { SignInScreen } from '../screens/SignInScreen';
import { HelpScreen } from '../screens/HelpScreen';
import { AboutScreen } from '../screens/AboutScreen';
import { PrivacyScreen } from '../screens/PrivacyScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { TasksScreen } from '../screens/TasksScreen';
import { CreateTaskScreen } from '../screens/CreateTaskScreen';
import { SearchScreen } from '../screens/SearchScreen';
import { OfflineScreen } from '../screens/OfflineScreen';
import { InboxScreen } from '../screens/InboxScreen';
import { PushScreen } from '../screens/PushScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { EditProfileScreen } from '../screens/EditProfileScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { AppearanceScreen } from '../screens/AppearanceScreen';
import { LanguageScreen } from '../screens/LanguageScreen';
import { AccessibilityScreen } from '../screens/AccessibilityScreen';
import { SecurityScreen } from '../screens/SecurityScreen';
import { PermissionsScreen } from '../screens/PermissionsScreen';
import { BillingScreen } from '../screens/BillingScreen';
import { UsageScreen } from '../screens/UsageScreen';
import { FeatureFlagsScreen } from '../screens/FeatureFlagsScreen';
import { DiagnosticsScreen } from '../screens/DiagnosticsScreen';
import { SupportScreen } from '../screens/SupportScreen';
import { FeedbackScreen } from '../screens/FeedbackScreen';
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
