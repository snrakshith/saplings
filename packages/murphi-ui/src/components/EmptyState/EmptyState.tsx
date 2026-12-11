import React from 'react';
import { Button } from '../Button/index.js';
export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: { label: string; onPress: () => void };
  children?: React.ReactNode;
}
export function EmptyState({ title, description, action, children }: EmptyStateProps) {
  return (
    <section style={{ textAlign: 'center', padding: 24 }}>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {children}
      {action && (
        <Button type="button" onClick={action.onPress}>
          {action.label}
        </Button>
      )}
    </section>
  );
}
