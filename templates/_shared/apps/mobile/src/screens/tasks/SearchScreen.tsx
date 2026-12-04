import React, { useState } from 'react';
import { PageHeader, Input, Card, Typography, EmptyState } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function SearchScreen(_props: ScreenProps) {
  const { data } = useLocalWorkspace();
  const [query, setQuery] = useState('');
  const matches = data.tasks.filter((task) =>
    task.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <PageHeader title="Search" description="Find tasks by name." />
      <Input label="Search tasks" value={query} onChangeText={setQuery} />
      <Typography color="muted">{matches.length} results</Typography>
      {!matches.length && <EmptyState title="No matches" description="Try a different search." />}
      {matches.map((task) => (
        <Card key={task.id}>
          <Typography>{task.title}</Typography>
          <Typography color="muted">{task.completed ? 'Completed' : 'Open'}</Typography>
        </Card>
      ))}
    </>
  );
}
