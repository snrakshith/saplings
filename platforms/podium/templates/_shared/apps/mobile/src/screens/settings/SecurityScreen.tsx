import React from 'react';
import { PageHeader, Card, Typography, Button } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function SecurityScreen(_props: ScreenProps) {
  const { setOpen } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Security" description="Manage access to this local workspace." />
      <Card gap={2}>
        <Typography>
          This profile is local, not an authenticated online account. Closing the workspace returns
          to the welcome screen.
        </Typography>
        <Typography color="muted">
          Do not store secrets or sensitive customer records in this local data store.
        </Typography>
        <Button onPress={() => setOpen(false)}>Close workspace</Button>
      </Card>
    </>
  );
}
