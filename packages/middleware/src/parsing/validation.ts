import type {
  Middleware,
  Next,
  Request,
  Response,
  ValidatedData,
  ValidationSchemas,
  ValidationTarget,
  AsyncSchema,
} from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { composeMiddleware } from '../core/compose.js';

const targets = new Set<ValidationTarget>(['body', 'query', 'params', 'headers']);
const issueCodes = new Set([
  'invalid_type',
  'invalid_string',
  'invalid_value',
  'invalid_union',
  'invalid_key',
  'invalid_element',
  'invalid_format',
  'too_small',
  'too_big',
  'unrecognized_keys',
  'not_multiple_of',
  'custom',
  'invalid_enum_value',
  'invalid_literal',
  'invalid_date',
  'invalid_arguments',
  'invalid_return_type',
  'invalid_intersection_types',
  'not_finite',
  'invalid_union_discriminator',
]);
const safeCode = (value: unknown) =>
  typeof value === 'string' && issueCodes.has(value) ? value : 'invalid';
export interface ValidationOptions {
  /** Explicit schema-owned names safe to expose; dynamic field names are redacted by default. */
  publicFieldNames?: readonly string[];
}
export interface SafeValidationIssue {
  code: string;
  path: readonly (string | number)[];
  message: string;
}
function issues(values: readonly unknown[], names: ReadonlySet<string>): SafeValidationIssue[] {
  return (Array.isArray(values) ? values : []).slice(0, 32).map((value) => {
    const issue =
      value && typeof value === 'object' ? (value as { code?: unknown; path?: unknown }) : {};
    const path = Array.isArray(issue.path)
      ? issue.path
          .slice(0, 16)
          .map((key: unknown) =>
            typeof key === 'number' && Number.isSafeInteger(key) && key >= 0
              ? key
              : typeof key === 'string' && names.has(key)
                ? key
                : '[field]',
          )
      : [];
    // Never forward validator messages, received input, stack traces or arbitrary issue details.
    return { code: safeCode(issue.code), path, message: 'Invalid value' };
  });
}
function compile<S extends ValidationSchemas>(schemas: S, options: ValidationOptions = {}) {
  const names = new Set(options.publicFieldNames ?? []);
  if (names.size > 256 || [...names].some((name) => !/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(name)))
    throw new TypeError('Invalid public validation field names');
  const entries: [ValidationTarget, AsyncSchema][] = [];
  for (const [target, schema] of Object.entries(schemas)) {
    if (!targets.has(target as ValidationTarget)) throw new TypeError('Invalid validation target');
    if (schema === undefined) continue;
    if (!schema || typeof schema.safeParseAsync !== 'function')
      throw new TypeError('Invalid async schema');
    entries.push([target as ValidationTarget, schema]);
  }
  return async (req: Request): Promise<ValidatedData<S>> => {
    delete req.validated;
    const result: Record<string, unknown> = {};
    for (const [target, schema] of entries) {
      const parsed = await schema.safeParseAsync(req[target]);
      if (!parsed.success)
        throw new HttpError('VALIDATION_ERROR', 'Invalid request', 422, {
          target,
          issues: issues(parsed.error.issues, names),
        });
      result[target] = parsed.data;
    }
    req.validated = result;
    return result as ValidatedData<S>;
  };
}
export function validate<S extends ValidationSchemas>(
  schemas: S,
  options: ValidationOptions = {},
): Middleware {
  const parse = compile(schemas, options);
  return async (req, _res, next) => {
    try {
      await parse(req);
    } catch (error) {
      return next(error);
    }
    next();
  };
}

/** Validation and typed handler are inseparable; the raw input is never cast to schema output. */
export function validatedHandler<S extends ValidationSchemas>(
  schemas: S,
  handler: (
    req: Request<ValidatedData<S>> & { validated: ValidatedData<S> },
    res: Response,
    next: Next,
  ) => unknown | Promise<unknown>,
  options: ValidationOptions = {},
): Middleware {
  if (typeof handler !== 'function') throw new TypeError('Validated handler required');
  return composeMiddleware(validate(schemas, options), async (req, res, next) => {
    await handler(req as Request<ValidatedData<S>> & { validated: ValidatedData<S> }, res, next);
  });
}
