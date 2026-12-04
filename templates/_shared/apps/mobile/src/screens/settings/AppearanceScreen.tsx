import React from 'react';
import { PageHeader, Card, RadioGroup } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function AppearanceScreen(_props: ScreenProps) {
  const { data, update } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Appearance" description="Choose how the app looks." />
      <Card gap={2}>
        <RadioGroup
          value={data.preferences.theme}
          options={[
            { label: 'System', value: 'system' },
            { label: 'Light', value: 'light' },
            { label: 'Dark', value: 'dark' },
          ]}
          onChange={(theme) => {
            void update((d) => ({ ...d, preferences: { ...d.preferences, theme } }));
          }}
        />
      </Card>
    </>
  );
}
