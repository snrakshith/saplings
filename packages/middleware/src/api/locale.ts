import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { appendVary, singletonHeader } from '../security/headers.js';
const locales = new WeakMap<Request, string>();
export const getLocale = (req: Request) => locales.get(req);
const range = /^(?:\*|[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*)$/;
export function negotiateLocale(supported: readonly string[], fallback: string): Middleware {
  const allowed = Intl.getCanonicalLocales([...supported]);
  const canonicalDefault = Intl.getCanonicalLocales(fallback)[0];
  if (!allowed.includes(canonicalDefault) || allowed.length > 100)
    throw new TypeError('Invalid locale policy');
  return (req, res, next) => {
    locales.delete(req);
    appendVary(res, 'Accept-Language');
    try {
      const raw = singletonHeader(req, 'accept-language');
      let chosen = canonicalDefault;
      if (raw !== undefined) {
        const parts = raw.split(',');
        if (raw.length > 2048 || parts.length > 32)
          throw new HttpError('INVALID_LANGUAGE', 'Invalid language preference', 400);
        const ranked = parts.map((p, index) => {
          const match = /^\s*([^;\s]+)\s*(?:;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/i.exec(p);
          if (!match || !range.test(match[1]))
            throw new HttpError('INVALID_LANGUAGE', 'Invalid language preference', 400);
          return { tag: match[1].toLowerCase(), q: Number(match[2] ?? 1), index };
        });
        if (new Set(ranked.map((r) => r.tag)).size !== ranked.length)
          throw new HttpError('INVALID_LANGUAGE', 'Invalid language preference', 400);
        const matches = (language: string, tag: string) =>
          tag === '*' ||
          language.toLowerCase() === tag ||
          language.toLowerCase().startsWith(tag + '-');
        const candidates = allowed
          .map((language) => {
            const direct = ranked
              .filter((r) => matches(language, r.tag))
              .sort((a, b) => b.tag.length - a.tag.length || a.index - b.index)[0];
            const base = ranked
              .filter(
                (r) => r.tag !== '*' && r.tag.startsWith(language.toLowerCase() + '-') && r.q > 0,
              )
              .sort((a, b) => b.q - a.q || a.index - b.index)[0];
            return {
              language,
              preference: direct?.tag === '*' ? (base ?? direct) : (direct ?? base),
            };
          })
          .filter((c) => c.preference && c.preference.q > 0)
          .sort(
            (a, b) =>
              b.preference!.q - a.preference!.q ||
              a.preference!.index - b.preference!.index ||
              Number(b.language === canonicalDefault) - Number(a.language === canonicalDefault),
          );
        if (candidates.length) chosen = candidates[0].language;
        else {
          const acceptable = allowed.filter(
            (language) => !ranked.some((r) => r.q === 0 && matches(language, r.tag)),
          );
          if (!acceptable.length)
            throw new HttpError('LANGUAGE_NOT_ACCEPTABLE', 'No acceptable language', 406);
          chosen = acceptable.includes(canonicalDefault) ? canonicalDefault : acceptable[0];
        }
      }
      locales.set(req, chosen);
      res.setHeader('Content-Language', chosen);
    } catch (error) {
      return next(error);
    }
    next();
  };
}
