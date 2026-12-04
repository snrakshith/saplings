import React from 'react';
import { PageHeader, Card, Typography, MetricCard } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function DiagnosticsScreen(_props: ScreenProps) {
  const { data } = useLocalWorkspace();
  return (
    <>
      <PageHeader title="Diagnostics" description="Inspect local application state." />
      <MetricCard label="Data schema version" value={data.version} />
      <Card gap={2}>
        <Typography>Runtime: local workspace</Typography>
        <Typography>Storage: device document</Typography>
        <Typography>Application version: 0.1.0</Typography>
        <Typography color="muted">
          No credentials or personal data are included in diagnostics.
        </Typography>
      </Card>
    </>
  );
}
