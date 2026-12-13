import React from 'react';
import { PageHeader, Card, Switch, Typography, Button } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function PushScreen({ go }: ScreenProps) {
  const { data, update, busy, id } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Notifications" description="Control local workspace messages." />
      <Card gap={2}>
        <Switch
          label="Workspace notifications"
          checked={data.preferences.notifications}
          disabled={busy}
          onChange={(notifications) => {
            void update((d) => ({ ...d, preferences: { ...d.preferences, notifications } }));
          }}
        />
        <Typography color="muted">
          Messages are stored in the inbox; OS push delivery is not connected.
        </Typography>
        <Button
          disabled={busy || !data.preferences.notifications}
          onPress={() => {
            void update((d) => ({
              ...d,
              notifications: [
                {
                  id: id(),
                  title: 'Workspace reminder',
                  body: 'Review your open tasks.',
                  read: false,
                },
                ...d.notifications,
              ].slice(0, 200),
            }));
          }}
        >
          Add workspace reminder
        </Button>
      </Card>
      <Button variant="outlined" onPress={() => go('Inbox')}>
        Open inbox
      </Button>
    </>
  );
}
