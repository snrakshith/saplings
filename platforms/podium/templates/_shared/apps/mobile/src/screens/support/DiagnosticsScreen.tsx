import React, { useSyncExternalStore } from 'react';
import { PageHeader, Card, Typography, MetricCard } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import { telemetry } from '../../telemetry';
import type { ScreenProps } from '../../navigation/types';

export function DiagnosticsScreen(_props: ScreenProps) {
  const { data } = useLocalWorkspace();
  useSyncExternalStore(telemetry.subscribe, telemetry.revision, telemetry.revision);
  const counts = telemetry.snapshot();
  return (
    <>
      <PageHeader title="Diagnostics" description="Inspect local application state." />
      <MetricCard label="Data schema version" value={data.version} />
      <Card gap={2}>
        <Typography>Runtime: local workspace</Typography>
        <Typography>Storage: device document</Typography>
        <Typography>Application version: 0.1.0</Typography>
        <Typography>
          Local telemetry: {data.preferences.analytics ? 'Enabled' : 'Disabled'}
        </Typography>
        <Typography>Screen transitions: {counts.screen_view}</Typography>
        <Typography>Successful saves: {counts.save_succeeded}</Typography>
        <Typography>Failed saves: {counts.save_failed}</Typography>
        <Typography color="muted">
          No credentials or personal data are included in diagnostics.
        </Typography>
      </Card>
    </>
  );
}
