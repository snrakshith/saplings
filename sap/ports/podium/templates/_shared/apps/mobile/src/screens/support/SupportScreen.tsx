import React from 'react';
import { PageHeader, Card, SettingsRow } from '@saplings/murph-appui';
import type { ScreenProps } from '../../navigation/types';

export function SupportScreen({ go }: ScreenProps) {
  return (
    <>
      <PageHeader title="Support" description="Get help or share feedback." />
      <Card gap={1}>
        <SettingsRow title="Help and FAQ" onPress={() => go('Help')} />
        <SettingsRow title="Send feedback" onPress={() => go('Feedback')} />
        <SettingsRow title="Diagnostics" onPress={() => go('Diagnostics')} />
      </Card>
    </>
  );
}
