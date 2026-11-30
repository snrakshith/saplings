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
