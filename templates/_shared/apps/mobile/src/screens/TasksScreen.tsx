import React from 'react';
import {
  PageHeader,
  Card,
  Typography,
  Badge,
  Button,
  Checkbox,
  EmptyState,
  Stack,
} from '@saplings/murph-appui';
import { useLocalWorkspace } from '../data/context';
import type { ScreenProps } from '../navigation/types';

export function TasksScreen({ go }: ScreenProps) {
  const { data, update, busy } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Tasks" description="Create, complete and manage your work." />
      <Stack direction="row" gap={2}>
        <Button onPress={() => go('CreateTask')}>Create task</Button>
        <Button variant="outlined" onPress={() => go('Search')}>
          Search
        </Button>
      </Stack>
      {!data.tasks.length && (
        <EmptyState title="No tasks yet" description="Create your first task." />
      )}
      {data.tasks.map((task) => (
        <Card key={task.id} gap={2}>
          <Checkbox
            label={task.title}
            checked={task.completed}
            disabled={busy}
            onChange={(completed) => {
              void update((d) => ({
                ...d,
                tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, completed } : t)),
              }));
            }}
          />
          <Badge>{task.priority}</Badge>
          <Typography color="muted">{task.completed ? 'Completed' : 'Open'}</Typography>
          <Button
            variant="outlined"
            disabled={busy}
            onPress={() => {
              void update((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== task.id) }));
            }}
          >
            Remove task
          </Button>
        </Card>
      ))}
    </>
  );
}
