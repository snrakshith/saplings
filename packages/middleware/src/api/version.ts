import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { appendVary, singletonHeader } from '../security/headers.js';

/** Structural subset of SDK ApiContract; supply the route's existing contract metadata. */
export interface ApiVersion {
  readonly version: string;
  readonly deprecatedAt?: string;
  readonly sunsetAt?: string;
}
const selected = new WeakMap<Request, Readonly<ApiVersion>>();
export const getApiVersion = (req: Request) => selected.get(req);

export function selectApiVersion(
  contracts: readonly ApiVersion[],
  defaultVersion: string,
): Middleware {
  const versions = new Map<string, Readonly<ApiVersion>>();
  for (const { version, deprecatedAt, sunsetAt } of contracts) {
    if (
      !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(version) ||
      versions.has(version) ||
      [deprecatedAt, sunsetAt].some(
        (date) => date !== undefined && !Number.isFinite(Date.parse(date)),
      ) ||
      (deprecatedAt && sunsetAt && Date.parse(deprecatedAt) > Date.parse(sunsetAt))
    )
      throw new TypeError('Invalid API version metadata');
    versions.set(version, Object.freeze({ version, deprecatedAt, sunsetAt }));
  }
  if (!versions.has(defaultVersion)) throw new TypeError('Default API version is not declared');
  return (req, res, next) => {
    selected.delete(req);
    appendVary(res, 'X-API-Version');
    try {
      const version = singletonHeader(req, 'x-api-version') ?? defaultVersion;
      const contract = versions.get(version);
      if (!contract) throw new HttpError('API_VERSION_UNSUPPORTED', 'Unsupported API version', 406);
      res.setHeader('X-API-Version', version);
      if (contract.deprecatedAt)
        res.setHeader('Deprecation', '@' + Math.floor(Date.parse(contract.deprecatedAt) / 1000));
      if (contract.sunsetAt) {
        const sunset = Date.parse(contract.sunsetAt);
        res.setHeader('Sunset', new Date(sunset).toUTCString());
        if (Date.now() >= sunset)
          throw new HttpError('API_VERSION_RETIRED', 'API version retired', 410);
      }
      selected.set(req, contract);
    } catch (error) {
      res.setHeader('Cache-Control', 'no-store');
      return next(error);
    }
    next();
  };
}
