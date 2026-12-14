import React from 'react';
import { PageHeader, Card, Switch, Typography } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function AccessibilityScreen(_props: ScreenProps) {
  const { data, update } = useLocalWorkspace();
  return (
    <>
      <PageHeader
        title="Accessibility"
        description="Adjust spacing and native accessibility preferences."
      />
      <Card gap={2}>
        <Switch
          label="Comfortable layout spacing"
          checked={data.preferences.largeText}
          onChange={(largeText) => {
            void update((d) => ({ ...d, preferences: { ...d.preferences, largeText } }));
          }}
        />
        <Typography>Text follows your device's font scaling settings.</Typography>
      </Card>
    </>
  );
}
