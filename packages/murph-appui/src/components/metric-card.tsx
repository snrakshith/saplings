import React from 'react';
import { Card, Typography } from './primitives.js';

export function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail?: string;
}) {
  return (
    <Card gap={1} style={{ flex: 1 }}>
      <Typography color="muted" variant="body2">
        {label}
      </Typography>
      <Typography variant="h4">{value}</Typography>
      {detail && <Typography variant="caption">{detail}</Typography>}
    </Card>
  );
}
