import type { ValidationIssue } from './types.js';
export interface FormSchema<T> {
  safeParseAsync(
    value: unknown,
  ): Promise<
    { success: true; data: T } | { success: false; error: { issues: readonly ValidationIssue[] } }
  >;
}
export interface FormState<T> {
  values: T;
  issues: readonly ValidationIssue[];
  submitting: boolean;
  submitError?: unknown;
}
export interface WizardStep<T> {
  id: string;
  validate(values: T): Promise<readonly ValidationIssue[]> | readonly ValidationIssue[];
}
export interface WizardViewProps<T> {
  wizard: ReturnType<typeof import('./wizard.js').createFormWizard<T>>;
  children: (
    state: ReturnType<WizardViewProps<T>['wizard']['getSnapshot']>,
  ) => import('react').ReactNode;
}
