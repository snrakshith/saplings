import { test, expect } from 'vitest';
import { z } from '../packages/uikit/dist/validation/compat/index.mjs';

test('native email validation rejects oversized and malformed input', () => {
  const email = z.string().email();
  expect(email.safeParse('member@example.com').success).toBe(true);
  expect(email.safeParse('a@' + '.'.repeat(40000) + '@').success).toBe(false);
  expect(email.safeParse('member@example').success).toBe(false);
});
