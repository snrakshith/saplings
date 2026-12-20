import React from 'react';
import { PageHeader, Card, Typography, Button } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function SignInScreen(_props: ScreenProps) {
  const { data, setOpen } = useLocalWorkspace();
  return (
    <>
      <PageHeader
        title="Open workspace"
        description="Continue with the local profile on this device."
      />
      <Card gap={2}>
        <Typography variant="h4">{data.profile.name}</Typography>
        <Typography>{data.profile.workspace}</Typography>
        <Typography color="muted">
          Local access only. No identity verification or online account is created.
        </Typography>
        <Button onPress={() => setOpen(true)}>Continue to workspace</Button>
      </Card>
    </>
  );
}
