import React, { useState } from 'react';
import { PageHeader, Card, Input, RadioGroup, Button } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import { styles } from './styles';
import type { ScreenProps } from '../../navigation/types';

export function CreateTaskScreen({ go }: ScreenProps) {
  const { update, busy, id } = useLocalWorkspace();
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  return (
    <>
      <PageHeader title="Create task" description="Give your task a name and priority." />
      <Card gap={2} style={styles.form}>
        <Input
          label="Task name"
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          maxLength={100}
          required
        />
        <RadioGroup
          label="Priority"
          value={priority}
          onChange={setPriority}
          options={[
            { label: 'Low', value: 'low' },
            { label: 'Medium', value: 'medium' },
            { label: 'High', value: 'high' },
          ]}
        />
        <Button
          disabled={busy || !title.trim()}
          onPress={() => {
            void update((d) => ({
              ...d,
              tasks: [{ id: id(), title: title.trim(), priority, completed: false }, ...d.tasks],
            })).then((ok) => {
              if (ok) go('Tasks');
            });
          }}
        >
          Save task
        </Button>
      </Card>
    </>
  );
}
