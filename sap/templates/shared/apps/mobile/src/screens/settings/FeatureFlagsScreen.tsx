import React from 'react';
import { PageHeader, Card, Switch, Typography, Button, RadioGroup } from '@saplings/murph-appui';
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
        <Switch
          label="Release enabled"
          checked={data.rollout.enabled}
          onChange={(enabled) => {
            void update((d) => ({ ...d, rollout: { ...d.rollout, enabled } }));
          }}
        />
        <RadioGroup
          label="Local rollout percentage"
          value={String(data.rollout.percentage)}
          options={[
            { label: '0%', value: '0' },
            { label: '50%', value: '50' },
            { label: '100%', value: '100' },
          ]}
          onChange={(percentage) => {
            void update((d) => ({
              ...d,
              rollout: { ...d.rollout, percentage: Number(percentage) },
            }));
          }}
        />
        <Button
          variant="outlined"
          onPress={() => {
            void update((d) => ({ ...d, rollout: { ...d.rollout, enabled: false } }));
          }}
        >
          Roll back release
        </Button>
        <Typography>
          {data.preferences.experimental
            ? 'Experimental preference enabled; release policy controls dashboard availability'
            : 'Standard experience enabled'}
        </Typography>
      </Card>
    </>
  );
}
