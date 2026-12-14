import type { SetupField, SetupValues } from '@saplings/types/console';
export type { SetupField, SetupValue, SetupValues } from '@saplings/types/console';

export interface SetupDomain {
  title: string;
  summary: string;
  fields: readonly SetupField[];
  steps: readonly string[];
  example: (values: SetupValues) => string;
}
