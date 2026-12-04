import React from 'react';
import { Button } from './feedback.js';
import { Card, Typography } from './primitives.js';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: { label: string; onPress: () => void };
}) {
  return (
    <Card gap={2}>
      <Typography variant="subtitle1">{title}</Typography>
      <Typography color="muted">{description}</Typography>
      {action && <Button onPress={action.onPress}>{action.label}</Button>}
    </Card>
  );
}
