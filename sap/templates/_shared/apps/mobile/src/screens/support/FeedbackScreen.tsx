import React, { useState } from 'react';
import { PageHeader, Card, Textarea, Button, Typography } from '@saplings/murph-appui';
import { useLocalWorkspace } from '../../data/context';
import type { ScreenProps } from '../../navigation/types';

export function FeedbackScreen(_props: ScreenProps) {
  const { data, update, busy, id } = useLocalWorkspace();
  const [message, setMessage] = useState('');
  return (
    <>
      <PageHeader
        title="Feedback"
        description="Save feedback for your workspace. It stays on this device."
      />
      <Card gap={2}>
        <Textarea label="Your feedback" value={message} onChangeText={setMessage} maxLength={500} />
        <Button
          disabled={busy || !message.trim()}
          onPress={() => {
            void update((d) => ({
              ...d,
              feedback: [{ id: id(), message: message.trim() }, ...d.feedback].slice(0, 100),
            })).then((ok) => {
              if (ok) setMessage('');
            });
          }}
        >
          Save feedback
        </Button>
      </Card>
      <Typography>{data.feedback.length} saved feedback entries</Typography>
      {data.feedback.map((item) => (
        <Card key={item.id}>
          <Typography>{item.message}</Typography>
        </Card>
      ))}
    </>
  );
}
