import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { appendVary, singletonHeader } from '../security/headers.js';

const media = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i;
const selection = new WeakMap<Request, string>();
export function getNegotiatedContentType(req: Request): string | undefined {
  return selection.get(req);
}
export function requireMethod(...methods: string[]): Middleware {
  if (!methods.length || methods.some((method) => !/^[A-Z]{1,20}$/.test(method)))
    throw new TypeError('Invalid allowed methods');
  const allowed = [...new Set(methods)];
  return (req, res, next) => {
    if (!allowed.includes(req.method ?? '')) {
      res.setHeader('Allow', allowed.join(', '));
      res.setHeader('Cache-Control', 'no-store');
      return next(new HttpError('METHOD_NOT_ALLOWED', 'Method not allowed', 405));
    }
    next();
  };
}
interface Range {
  type: string;
  subtype: string;
  quality: number;
  specificity: number;
  order: number;
}
function ranges(header: string): Range[] {
  if (!header || header.length > 8192)
    throw new HttpError('INVALID_ACCEPT', 'Invalid Accept header', 400);
  const entries = header.split(',');
  if (entries.length > 64) throw new HttpError('INVALID_ACCEPT', 'Invalid Accept header', 400);
  return entries.map((entry, order) => {
    const [range, ...parameters] = entry
      .trim()
      .toLowerCase()
      .split(';')
      .map((value) => value.trim());
    const [type, subtype, ...extra] = range.split('/');
    if (
      extra.length ||
      !type ||
      !subtype ||
      (type === '*' && subtype !== '*') ||
      (type !== '*' && subtype !== '*' && !media.test(range)) ||
      (type !== '*' && subtype === '*' && !media.test(type + '/x')) ||
      parameters.length > 1 ||
      (parameters.length && !/^q=(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(parameters[0]))
    )
      throw new HttpError('INVALID_ACCEPT', 'Invalid Accept header', 400);
    return {
      type,
      subtype,
      quality: parameters.length ? Number(parameters[0].slice(2)) : 1,
      specificity: type === '*' ? 0 : subtype === '*' ? 1 : 2,
      order,
    };
  });
}
/** Negotiates explicitly supported parameter-free media types. Handler reads the decision and serializes accordingly. */
export function negotiateContentType(...types: string[]): Middleware {
  if (!types.length || types.some((type) => !media.test(type)))
    throw new TypeError('Invalid response types');
  const offered = [...new Set(types.map((type) => type.toLowerCase()))];
  return (req, res, next) => {
    selection.delete(req);
    try {
      appendVary(res, 'Accept');
      const header = singletonHeader(req, 'accept');
      if (header === undefined) selection.set(req, offered[0]);
      else {
        const accepted = ranges(header);
        let best: { type: string; quality: number; specificity: number } | undefined;
        for (const offer of offered) {
          const [type, subtype] = offer.split('/');
          const matching = accepted
            .filter(
              (range) =>
                (range.type === '*' || range.type === type) &&
                (range.subtype === '*' || range.subtype === subtype),
            )
            .sort((a, b) => b.specificity - a.specificity || a.order - b.order)[0];
          if (
            matching &&
            matching.quality > 0 &&
            (!best ||
              matching.quality > best.quality ||
              (matching.quality === best.quality && matching.specificity > best.specificity))
          )
            best = { type: offer, quality: matching.quality, specificity: matching.specificity };
        }
        if (!best) throw new HttpError('NOT_ACCEPTABLE', 'No acceptable response type', 406);
        selection.set(req, best.type);
      }
    } catch (error) {
      return next(error);
    }
    next();
  };
}
