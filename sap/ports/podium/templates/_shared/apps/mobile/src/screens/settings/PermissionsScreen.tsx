import React from 'react';
import { Alert, Linking } from 'react-native';
import { PageHeader, Card, Typography, Button } from '@saplings/murph-appui';
import type { ScreenProps } from '../../navigation/types';

export function PermissionsScreen(_props: ScreenProps) {
  return (
    <>
      <PageHeader title="Permissions" description="Review access in your device settings." />
      <Card gap={2}>
        <Typography>Manage operating-system permissions directly in Settings.</Typography>
        <Button
          onPress={() => {
            void Linking.openSettings().catch(() => Alert.alert('Settings unavailable'));
          }}
        >
          Open device settings
        </Button>
      </Card>
    </>
  );
}
