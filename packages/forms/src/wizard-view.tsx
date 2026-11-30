'use client';
import { useState, useSyncExternalStore } from 'react';
import type { WizardViewProps } from './controller-types.js';
export function WizardForm<T>({ wizard, children }: WizardViewProps<T>) {
  const state = useSyncExternalStore(wizard.subscribe, wizard.getSnapshot, wizard.getSnapshot);
  const [failed, setFailed] = useState(false);
  const busy = state.validating || state.submitting;
  return (
    <form
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        setFailed(false);
        void wizard.next().catch(() => setFailed(true));
      }}
    >
      <fieldset disabled={busy}>
        <legend>
          Step {state.step + 1} of {state.stepCount}
        </legend>
        {children(state)}
      </fieldset>
      {[...state.stepIssues, ...state.issues].map((issue, i) => (
        <p key={i} role="alert">
          {issue.message}
        </p>
      ))}
      {(failed || state.submitError !== undefined) && (
        <p role="alert">Unable to complete this step.</p>
      )}
      {state.step > 0 && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setFailed(false);
            wizard.back();
          }}
        >
          Back
        </button>
      )}
      <button type="submit" disabled={busy}>
        {state.step + 1 === state.stepCount ? 'Submit' : 'Next'}
      </button>
    </form>
  );
}
