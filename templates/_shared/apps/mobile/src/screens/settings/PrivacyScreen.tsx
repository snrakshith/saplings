import React from 'react';
import { PageHeader, Card, Typography, Switch } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function PrivacyScreen(_props: ScreenProps) {
  const { data, update, busy } = useLocalWorkspace();
  return (
    <>
      <PageHeader
        title="Privacy and consent"
        description="Manage your preferences for data collection."
      />
      <Card gap={2}>
        <Typography>
          Enable anonymous in-memory counters for local diagnostics. Nothing is transmitted.
          Turning off consent clears the counters.
        </Typography>
        <Switch
          label="Analytics consent"
          checked={data.preferences.analytics}
          disabled={busy}
          onChange={(analytics) => {
            void update((d) => ({ ...d, preferences: { ...d.preferences, analytics } }));
          }}
        />
      </Card>
    </>
  );
}
