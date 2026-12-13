import React from 'react';
import { PageHeader, Card, Typography, Badge, Button } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function BillingScreen(_props: ScreenProps) {
  const { data, update, busy } = useLocalWorkspace();
  return (
    <>
      <PageHeader
        title="Plans and billing"
        description="Choose a workspace plan. Local selection does not start a paid subscription."
      />
      {data.plans.map((plan) => (
        <Card key={plan.id} gap={2}>
          <Typography variant="h4">{plan.name}</Typography>
          <Typography>{plan.description}</Typography>
          {data.plan === plan.id ? (
            <Badge>Current plan</Badge>
          ) : (
            <Button
              disabled={busy}
              onPress={() => {
                void update((d) => ({ ...d, plan: plan.id }));
              }}
            >
              Select plan
            </Button>
          )}
        </Card>
      ))}
    </>
  );
}
