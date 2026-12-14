import React from 'react';
import { PageHeader, Card, MetricCard, Typography } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function OfflineScreen(_props: ScreenProps) {
  const { data } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Local storage" description="Your workspace is available offline." />
      <MetricCard label="Saved tasks" value={data.tasks.length} />
      <Card gap={2}>
        <Typography>
          Changes are saved on this device. The bundled JSON supplies the initial data only.
        </Typography>
        <Typography color="muted">
          Cross-device synchronization is unavailable until a backend is connected.
        </Typography>
      </Card>
    </>
  );
}
