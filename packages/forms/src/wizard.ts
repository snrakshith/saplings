import { createFormController } from './controller.js';
import type { FormSchema, WizardStep } from './controller-types.js';
import type { ValidationIssue } from './types.js';
/** Final submission always checks the complete schema, including earlier steps. */
export function createFormWizard<T>(
  initial: T,
  steps: readonly WizardStep<T>[],
  schema: FormSchema<T>,
  submit: (values: T) => Promise<void>,
) {
  if (
    !steps.length ||
    steps.some((s) => !s.id) ||
    new Set(steps.map((s) => s.id)).size !== steps.length
  )
    throw new Error('Expected unique wizard steps');
  const form = createFormController(initial, schema, submit);
  let step = 0,
    validating = false,
    generation = 0;
  let issues: readonly ValidationIssue[] = [];
  const listeners = new Set<() => void>();
  const snapshot = () => ({
    ...form.getSnapshot(),
    step,
    stepCount: steps.length,
    stepId: steps[step].id,
    validating,
    stepIssues: issues,
  });
  let state = snapshot();
  function publish() {
    state = snapshot();
    for (const fn of [...listeners]) fn();
  }
  form.subscribe(publish);
  function invalidate() {
    generation++;
    validating = false;
    issues = [];
  }
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setField(path: readonly (string | number)[], value: unknown) {
      if (state.submitting) throw new Error('Form submission in progress');
      invalidate();
      form.setField(path, value);
    },
    back() {
      if (state.submitting) return;
      invalidate();
      step = Math.max(0, step - 1);
      publish();
    },
    reset() {
      if (state.submitting) return;
      invalidate();
      step = 0;
      form.reset();
    },
    async next() {
      if (validating || state.submitting) return false;
      const version = ++generation;
      validating = true;
      publish();
      try {
        const errors = await steps[step].validate(state.values);
        if (version !== generation) return false;
        issues = errors;
        if (errors.length) return false;
        if (step === steps.length - 1) return await form.submit();
        step++;
        return true;
      } finally {
        if (version === generation) {
          validating = false;
          publish();
        }
      }
    },
  };
}
