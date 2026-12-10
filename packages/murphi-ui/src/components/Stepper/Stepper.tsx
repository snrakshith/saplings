import React from 'react';
export interface StepperProps {
  steps: readonly string[];
  activeStep: number;
  onChange?: (step: number) => void;
}
export function Stepper({ steps, activeStep, onChange }: StepperProps) {
  return (
    <ol
      aria-label="Steps"
      style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: 0, listStyle: 'none' }}
    >
      {steps.map((step, i) => (
        <li key={i} aria-current={i === activeStep ? 'step' : undefined}>
          {onChange ? (
            <button type="button" onClick={() => onChange(i)}>
              {i + 1}. {step}
            </button>
          ) : (
            <span>
              {i + 1}. {step}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
