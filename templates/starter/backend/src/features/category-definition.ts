import type { JsonRecord } from '@saplings/sdk';

export interface CategoryField {
  key: string;
  label: string;
  type: 'text' | 'integer';
  sample: string | number;
}

export interface CategoryDefinition {
  title: string;
  fields: CategoryField[];
  prepare(input: unknown): JsonRecord;
  transitions?: Readonly<Record<string, readonly string[]>>;
  reviewTransitions?: Readonly<Record<string, readonly string[]>>;
}

/** Generated applications replace only this definition, never the authentication or API runtime. */
export function categoryDefinition(): CategoryDefinition | undefined {
  return undefined;
}

export function machineApiEnabled() {
  return false;
}
