import React from 'react';
import {
  PageHeader,
  MetricCard,
  Stack,
  Card,
  Typography,
  SettingsRow,
} from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function UsageScreen({ go }: ScreenProps) {
  const { data } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Usage" description="Review activity stored in your workspace." />
      <Stack direction="row" gap={2}>
        <MetricCard label="Tasks" value={data.tasks.length} />
        <MetricCard label="Messages" value={data.notifications.length} />
      </Stack>
      <Card gap={2}>
        <Typography>Current plan: {data.plan}</Typography>
        <SettingsRow title="Manage plan" onPress={() => go('Billing')} />
      </Card>
    </>
  );
}
