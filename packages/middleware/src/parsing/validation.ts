import type { Middleware, Request, ValidationSchemas } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';

export function validate(schemas: ValidationSchemas): Middleware {
  return async (req, _res, next) => {
    try {
      const parsed: Record<string, unknown> = {};
      for (const [key, schema] of Object.entries(schemas)) {
        if (!schema) continue;
        const r = await schema.safeParseAsync(req[key as keyof Request]);
        if (!r.success)
          throw new HttpError('VALIDATION_ERROR', 'Invalid request', 422, {
            target: key,
            issues: r.error.issues,
          });
        parsed[key] = r.data;
      }
      req.validated = parsed;
      next();
    } catch (e) {
      next(e);
    }
  };
}
