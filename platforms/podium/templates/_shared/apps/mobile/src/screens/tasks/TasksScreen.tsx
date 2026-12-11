import React from 'react';
import { PageHeader, Button, EmptyState, Stack } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import { TaskCard } from '../../components/task-card/TaskCard';
import type { ScreenProps } from '../../navigation/types';

export function TasksScreen({ go }: ScreenProps) {
  const { data, update, busy } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Tasks" description="Create, edit, complete and manage your work." />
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
        <TaskCard
          key={task.id}
          task={task}
          busy={busy}
          save={(patch) =>
            update((d) => ({
              ...d,
              tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, ...patch } : t)),
            }))
          }
          remove={() => {
            void update((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== task.id) }));
          }}
        />
      ))}
    </>
  );
}
