import React from 'react';
import { PageHeader, Card, SettingsRow, Button } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import { styles } from './styles';
import type { ScreenProps } from '../../navigation/types';

export function SettingsScreen({ go }: ScreenProps) {
  const { setOpen } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Settings" description="Customize your workspace experience." />
      <Card gap={1} style={styles.group}>
        <SettingsRow title="Appearance" onPress={() => go('Appearance')} />
        <SettingsRow title="Language" onPress={() => go('Language')} />
        <SettingsRow title="Accessibility" onPress={() => go('Accessibility')} />
        <SettingsRow title="Privacy and consent" onPress={() => go('Privacy')} />
        <SettingsRow title="Permissions" onPress={() => go('Permissions')} />
        <SettingsRow title="Security" onPress={() => go('Security')} />
        <SettingsRow title="Plans and billing" onPress={() => go('Billing')} />
        <SettingsRow title="Feature flags" onPress={() => go('FeatureFlags')} />
        <SettingsRow title="Local storage" onPress={() => go('Offline')} />
        <SettingsRow title="Diagnostics" onPress={() => go('Diagnostics')} />
        <SettingsRow title="About this app" onPress={() => go('About')} />
      </Card>
      <Button variant="outlined" style={styles.closeButton} onPress={() => setOpen(false)}>
        Close workspace
      </Button>
    </>
  );
}
