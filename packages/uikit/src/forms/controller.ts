import { replaceField } from './path.js';
import type { FormSchema, FormState } from './controller-types.js';
/** Controlled form workflow. Values are replaced immutably; stale async validations are ignored. */
export function createFormController<T>(
  initial: T,
  schema: FormSchema<T>,
  submit: (value: T) => Promise<void>,
) {
  let state: FormState<T> = { values: initial, issues: [], submitting: false };
  let revision = 0;
  const listeners = new Set<() => void>();
  function update(next: FormState<T>) {
    state = next;
    for (const fn of [...listeners]) fn();
  }
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setValues(values: T) {
      if (state.submitting) throw new Error('Form submission in progress');
      revision++;
      update({ ...state, values, issues: [], submitError: undefined });
    },
    setField(path: readonly (string | number)[], value: unknown) {
      if (state.submitting) throw new Error('Form submission in progress');
      const values = replaceField(state.values, path, value);
      revision++;
      update({ ...state, values, issues: [], submitError: undefined });
    },
    reset() {
      if (state.submitting) throw new Error('Form submission in progress');
      revision++;
      update({ values: initial, issues: [], submitting: false });
    },
    async submit() {
      if (state.submitting) return false;
      const id = ++revision;
      const values = state.values;
      update({ ...state, submitting: true, submitError: undefined });
      try {
        const result = await schema.safeParseAsync(values);
        if (id !== revision) return false;
        if (!result.success) {
          update({ ...state, issues: 'error' in result ? result.error.issues : result.issues, submitting: false });
          return false;
        }
        await submit(result.data);
        if (id === revision) update({ ...state, issues: [], submitting: false });
        return true;
      } catch (error) {
        if (id === revision) update({ ...state, submitting: false, submitError: error });
        return false;
      }
    },
  };
}
