export type { FormSchema, FormState, WizardStep } from '@saplings/types/forms';

export interface WizardViewProps<T> {
  wizard: ReturnType<typeof import('./wizard.js').createFormWizard<T>>;
  children: (
    state: ReturnType<WizardViewProps<T>['wizard']['getSnapshot']>,
  ) => import('react').ReactNode;
}
