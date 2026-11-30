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
