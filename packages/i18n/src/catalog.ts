import { resolveLocale, textDirection } from './locale.js';
import { createTranslator } from './translation.js';
import type { Messages } from './types.js';
/** Resolve a locale and use each message catalog's own plural rules during fallback. */
export function localize(
  preferred: readonly string[],
  catalogs: Readonly<Record<string, Messages>>,
  fallback: string,
) {
  const locale = resolveLocale(preferred, Object.keys(catalogs), fallback);
  const active = createTranslator(locale, catalogs[locale]);
  const backup = createTranslator(fallback, catalogs[fallback]);
  return {
    locale,
    dir: textDirection(locale),
    t: (key: string, values?: Readonly<Record<string, string | number>>) =>
      Object.hasOwn(catalogs[locale], key) ? active(key, values) : backup(key, values),
  };
}
