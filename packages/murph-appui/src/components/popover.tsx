import React from 'react';
import { Modal, View, Pressable } from 'react-native';
import { Box, Stack, Typography } from './primitives.js';
import { Button } from './feedback.js';
import { useAppTheme } from '../core/theme.js';
export interface PopoverProps {
  label: string;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}
export function Popover({ label, children, open, onOpenChange }: PopoverProps) {
  const [local, setLocal] = React.useState(false);
  const shown = open ?? local;
  const { theme } = useAppTheme();
  const change = (v: boolean) => {
    if (open === undefined) setLocal(v);
    onOpenChange?.(v);
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: shown }}
        onPress={() => change(!shown)}
      >
        <Typography>{label}</Typography>
      </Pressable>
      <Modal transparent visible={shown} onRequestClose={() => change(false)}>
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            padding: 24,
            backgroundColor: 'rgba(0,0,0,0.4)',
          }}
        >
          <View
            accessibilityViewIsModal
            style={{
              padding: 16,
              backgroundColor: theme.colors.background.paper,
              borderRadius: theme.shape.borderRadius,
            }}
          >
            {children}
            <Button onPress={() => change(false)}>Close</Button>
          </View>
        </View>
      </Modal>
    </>
  );
}
