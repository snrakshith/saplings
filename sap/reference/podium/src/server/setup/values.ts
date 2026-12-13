import { validateOnboardingValues } from '@saplings/types/console';
import type { DomainId, SetupValues } from '../../onboarding.js';
import { InputError } from '../input.js';

export function setupValues(id: DomainId, input: unknown): SetupValues {
  try {
    return validateOnboardingValues(id, input);
  } catch (error) {
    throw new InputError(error instanceof Error ? error.message : 'Invalid setup values.');
  }
}
