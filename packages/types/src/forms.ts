export type FormErrors<T> = Partial<Record<keyof T, string>>;

export interface Field<T> {
  name: keyof T & string;
  label: string;
  type?: 'text' | 'email' | 'password' | 'number';
}

export interface ValidationIssue {
  path: readonly PropertyKey[];
  message: string;
}

export interface FormSchema<T> {
  safeParseAsync(
    value: unknown,
  ): Promise<
    | { success: true; data: T }
    | { success: false; error: { issues: readonly ValidationIssue[] } }
    | { success: false; issues: readonly ValidationIssue[] }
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
