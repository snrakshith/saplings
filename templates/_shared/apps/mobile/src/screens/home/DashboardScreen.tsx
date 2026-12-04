import React from 'react';
import {
  PageHeader,
  MetricCard,
  Stack,
  Card,
  Progress,
  Typography,
  Button,
} from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function DashboardScreen({ go }: ScreenProps) {
  const { data } = useLocalWorkspace();
  const complete = data.tasks.filter((task) => task.completed).length;
  return (
    <>
      <PageHeader title="Dashboard" description="An overview of workspace activity." />
      <Stack direction="row" gap={2}>
        <MetricCard label="Total tasks" value={data.tasks.length} />
        <MetricCard label="Completed" value={complete} />
      </Stack>
      <Card gap={2}>
        <Typography variant="subtitle1">Completion</Typography>
        <Progress value={complete} max={Math.max(1, data.tasks.length)} />
        <Typography>
          {complete} of {data.tasks.length} tasks completed
        </Typography>
      </Card>
      <Button onPress={() => go('Tasks')}>View tasks</Button>
    </>
  );
}
