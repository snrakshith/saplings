import { useCallback } from 'react';
import { useToggle as useStandardToggle } from '@saplings/hooks';

/** Tuple adapter for the original toolkit contract. */
export function useToggle(initial = false): [boolean, (next?: boolean) => void, () => void] {
  const { value, set, toggle } = useStandardToggle(initial);
  const update = useCallback((next?: boolean) => next === undefined ? toggle() : set(next), [set, toggle]);
  return [value, update, toggle];
}
