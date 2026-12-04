import React from 'react';
import {
  PageHeader,
  Card,
  Typography,
  SettingsRow,
  MetricCard,
  Stack,
} from '@saplings/murph-appui';
import { useLocalWorkspace } from '../data/context';
import type { ScreenProps } from '../navigation/types';

export function HomeScreen({ go }: ScreenProps) {
  const { data } = useLocalWorkspace();
  return (
    <>
      <PageHeader title={'Welcome, ' + data.profile.name} description={data.profile.workspace} />
      <Stack direction="row" gap={2}>
        <MetricCard label="Open tasks" value={data.tasks.filter((t) => !t.completed).length} />
        <MetricCard label="Unread" value={data.notifications.filter((n) => !n.read).length} />
      </Stack>
      <Card gap={1}>
        <SettingsRow
          title="Dashboard"
          description="Track your progress"
          onPress={() => go('Dashboard')}
        />
        <SettingsRow title="Tasks" description="Manage work items" onPress={() => go('Tasks')} />
        <SettingsRow title="Notification inbox" onPress={() => go('Inbox')} />
        <SettingsRow title="Profile" onPress={() => go('Profile')} />
        <SettingsRow title="Settings" onPress={() => go('Settings')} />
        <SettingsRow title="Support" onPress={() => go('Support')} />
      </Card>
    </>
  );
}
