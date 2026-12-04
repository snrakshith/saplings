import React from 'react';
import { Pressable } from 'react-native';
import { Stack, Typography } from './primitives.js';

export function SettingsRow({
  title,
  description,
  onPress,
}: {
  title: string;
  description?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={{ minHeight: 48, justifyContent: 'center', paddingVertical: 8 }}
    >
      <Stack direction="row" align="center" justify="space-between" gap={2}>
        <Stack gap={1} style={{ flex: 1 }}>
          <Typography variant="subtitle1">{title}</Typography>
          {description && (
            <Typography color="muted" variant="body2">
              {description}
            </Typography>
          )}
        </Stack>
        <Typography color="muted" accessibilityElementsHidden>
          ›
        </Typography>
      </Stack>
    </Pressable>
  );
}
