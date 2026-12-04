import React from 'react';
import { PageHeader, Card, Switch, Typography } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function FeatureFlagsScreen(_props: ScreenProps) {
  const { data, update } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Feature flags" description="Manage optional local capabilities." />
      <Card gap={2}>
        <Switch
          label="Experimental experience"
          checked={data.preferences.experimental}
          onChange={(experimental) => {
            void update((d) => ({ ...d, preferences: { ...d.preferences, experimental } }));
          }}
        />
        <Typography>
          {data.preferences.experimental
            ? 'Experimental experience enabled'
            : 'Standard experience enabled'}
        </Typography>
      </Card>
    </>
  );
}
