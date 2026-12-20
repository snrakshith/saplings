import React from 'react';
import { PageHeader, Card, Avatar, Typography, Button, Stack } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function ProfileScreen({ go }: ScreenProps) {
  const { data } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Profile" description="Manage your local account details." />
      <Card gap={2}>
        <Stack direction="row" align="center" gap={2}>
          <Avatar initials={data.profile.name.slice(0, 2).toUpperCase()} size={64} />
          <Stack gap={1}>
            <Typography variant="h4">{data.profile.name}</Typography>
            <Typography>{data.profile.role}</Typography>
          </Stack>
        </Stack>
        <Typography>{data.profile.workspace}</Typography>
        <Button onPress={() => go('EditProfile')}>Edit profile</Button>
      </Card>
    </>
  );
}
