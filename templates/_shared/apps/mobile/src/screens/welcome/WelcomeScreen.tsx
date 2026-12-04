import React from 'react';
import { PageHeader, Card, Typography, Button, SettingsRow } from '@saplings/murph-appui';
import type { ScreenProps } from '../../navigation/types';

export function WelcomeScreen({ go }: ScreenProps) {
  return (
    <>
      <PageHeader
        title="Welcome"
        description="Organize your work, stay informed and personalize your workspace."
      />
      <Card gap={2}>
        <Typography variant="h4">Your day, organized.</Typography>
        <Typography>Manage tasks and preferences without a network connection.</Typography>
        <Button onPress={() => go('SignIn')}>Open workspace</Button>
      </Card>
      <SettingsRow title="Help and FAQ" onPress={() => go('Help')} />
      <SettingsRow title="Privacy and consent" onPress={() => go('Privacy')} />
      <SettingsRow title="About this app" onPress={() => go('About')} />
    </>
  );
}
