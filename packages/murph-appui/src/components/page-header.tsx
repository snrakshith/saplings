import React from 'react';
import { Stack, Typography } from './primitives.js';

export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <Stack gap={1}>
      <Typography variant="h4" accessibilityRole="header">
        {title}
      </Typography>
      {description && <Typography color="muted">{description}</Typography>}
    </Stack>
  );
}
