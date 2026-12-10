import type { FormErrors } from './fields.js';
/** Maps Zod-compatible schemas, including @saplings/validations, to field errors. */
export async function validateSchema<T extends Record<string, unknown>>(
  schema: {
    safeParseAsync(value: unknown): Promise<
      | { success: true; data: T }
      | {
          success: false;
          error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] };
        }
    >;
  },
  input: unknown,
): Promise<
  { success: true; data: T } | { success: false; errors: FormErrors<T>; formErrors: string[] }
> {
  const result = await schema.safeParseAsync(input);
  if (result.success) return result;
  const errors: FormErrors<T> = {};
  const formErrors: string[] = [];
  for (const issue of result.error.issues) {
    const key = issue.path[0];
    if (typeof key !== 'string') formErrors.push(issue.message);
    else if (!Object.hasOwn(errors, key))
      Object.defineProperty(errors, key, {
        value: issue.message,
        enumerable: true,
        configurable: true,
      });
  }
  return { success: false, errors, formErrors };
}
