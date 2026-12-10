import type { ValidationIssue } from '@saplings/types/forms';
export type { FormState, WizardStep } from '@saplings/types/forms';

/** Accept both the foundation and Zod-compatible validation contracts. */
export interface FormSchema<T> {
  safeParseAsync(value: unknown): Promise<
    | { success: true; data: T }
    | { success: false; error: { issues: readonly ValidationIssue[] } }
    | { success: false; issues: readonly ValidationIssue[] }
  >;
}

export interface WizardViewProps<T> {
  wizard: ReturnType<typeof import('./wizard.js').createFormWizard<T>>;
  children: (
    state: ReturnType<WizardViewProps<T>['wizard']['getSnapshot']>,
  ) => import('react').ReactNode;
}
