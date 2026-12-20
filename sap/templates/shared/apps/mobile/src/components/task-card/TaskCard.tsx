import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Badge, Button, Card, Checkbox, Input, RadioGroup, Stack } from '@saplings/murph-appui';
import { styles } from './styles';
import type { Priority, Task } from '../../data/types';

export function TaskCard({
  task,
  busy,
  save,
  remove,
}: {
  task: Task;
  busy: boolean;
  save: (patch: Partial<Omit<Task, 'id'>>) => Promise<boolean>;
  remove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [priority, setPriority] = useState<Priority>(task.priority);
  return (
    <Card gap={2} style={styles.card}>
      {editing ? (
        <>
          <Input label="Task name" value={title} onChangeText={setTitle} maxLength={100} />
          <RadioGroup
            label="Priority"
            value={priority}
            options={[
              { label: 'Low', value: 'low' },
              { label: 'Medium', value: 'medium' },
              { label: 'High', value: 'high' },
            ]}
            onChange={setPriority}
          />
          <Button
            disabled={busy || !title.trim()}
            onPress={() => {
              void save({ title: title.trim(), priority }).then((ok) => {
                if (ok) setEditing(false);
              });
            }}
          >
            Save changes
          </Button>
          <Button variant="outlined" onPress={() => setEditing(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <>
          <Checkbox
            label={task.title}
            checked={task.completed}
            disabled={busy}
            onChange={(completed) => {
              void save({ completed });
            }}
          />
          <Badge>{task.priority}</Badge>
          <Stack direction="row" gap={2} wrap style={styles.actions}>
            <Button
              variant="outlined"
              disabled={busy}
              onPress={() => {
                setTitle(task.title);
                setPriority(task.priority);
                setEditing(true);
              }}
            >
              Edit task
            </Button>
            <Button
              variant="outlined"
              disabled={busy}
              onPress={() =>
                Alert.alert('Remove task?', 'This action cannot be undone.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: remove },
                ])
              }
            >
              Remove task
            </Button>
          </Stack>
        </>
      )}
    </Card>
  );
}
