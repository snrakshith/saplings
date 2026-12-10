import React from 'react';
import { Pressable } from 'react-native';
import { Box, Stack, Typography } from './primitives.js';
export interface StepperProps {
  steps: readonly string[];
  activeStep: number;
  onChange?: (step: number) => void;
}
export function Stepper({ steps, activeStep, onChange }: StepperProps) {
  return (
    <Stack direction="row" wrap gap={1}>
      {steps.map((step, i) => (
        <Pressable
          key={i}
          accessibilityRole={onChange ? 'button' : undefined}
          accessibilityState={{ selected: i === activeStep }}
          disabled={!onChange}
          onPress={() => onChange?.(i)}
        >
          <Typography color={i === activeStep ? 'primary' : undefined}>
            {i + 1}. {step}
          </Typography>
        </Pressable>
      ))}
    </Stack>
  );
}
