import React from 'react';
import {
  PageHeader,
  Card,
  Typography,
  Badge,
  Button,
  EmptyState,
  SettingsRow,
} from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function InboxScreen({ go }: ScreenProps) {
  const { data, update, busy } = useLocalWorkspace();
  return (
    <>
      <PageHeader
        title="Notification inbox"
        description="Stay up to date with workspace messages."
      />
      <Button
        variant="outlined"
        disabled={busy || data.notifications.every((n) => n.read)}
        onPress={() => {
          void update((d) => ({
            ...d,
            notifications: d.notifications.map((n) => ({ ...n, read: true })),
          }));
        }}
      >
        Mark all read
      </Button>
      {!data.notifications.length && (
        <EmptyState title="You're all caught up" description="New messages will appear here." />
      )}
      {data.notifications.map((notice) => (
        <Card key={notice.id} gap={1}>
          <Typography variant="subtitle1">{notice.title}</Typography>
          <Typography>{notice.body}</Typography>
          <Badge>{notice.read ? 'Read' : 'Unread'}</Badge>
          {!notice.read && (
            <Button
              variant="outlined"
              disabled={busy}
              onPress={() => {
                void update((d) => ({
                  ...d,
                  notifications: d.notifications.map((n) =>
                    n.id === notice.id ? { ...n, read: true } : n,
                  ),
                }));
              }}
            >
              Mark read
            </Button>
          )}
        </Card>
      ))}
      <SettingsRow title="Notification settings" onPress={() => go('Push')} />
    </>
  );
}
