import React from 'react';
import { PageHeader, Card, Typography, SettingsRow } from '@saplings/murph-appui';
import type { ScreenProps } from '../../navigation/types';

export function AboutScreen({ go }: ScreenProps) {
  return (
    <>
      <PageHeader title="About this app" description="Saplings Mobile · 0.1.0" />
      <Card gap={2}>
        <Typography>React Native application built on reusable Saplings packages.</Typography>
        <Typography color="muted">
          Local-first workspace. No external service is required.
        </Typography>
      </Card>
      <SettingsRow title="Privacy and consent" onPress={() => go('Privacy')} />
    </>
  );
}
