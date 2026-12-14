import React, { useState } from 'react';
import { PageHeader, Card, Input, Button } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function EditProfileScreen({ go }: ScreenProps) {
  const { data, update, busy } = useLocalWorkspace();
  const [name, setName] = useState(data.profile.name);
  const [workspace, setWorkspace] = useState(data.profile.workspace);
  return (
    <>
      <PageHeader title="Edit profile" description="Update your display name and workspace name." />
      <Card gap={2}>
        <Input label="Display name" value={name} onChangeText={setName} maxLength={80} />
        <Input
          label="Workspace name"
          value={workspace}
          onChangeText={setWorkspace}
          maxLength={80}
        />
        <Button
          disabled={busy || !name.trim() || !workspace.trim()}
          onPress={() => {
            void update((d) => ({
              ...d,
              profile: { ...d.profile, name: name.trim(), workspace: workspace.trim() },
            })).then((ok) => {
              if (ok) go('Profile');
            });
          }}
        >
          Save profile
        </Button>
      </Card>
    </>
  );
}
