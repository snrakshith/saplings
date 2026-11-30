export function textDirection(locale: string): 'ltr' | 'rtl' {
  const language = new Intl.Locale(locale).language;
  return new Set(['ar', 'fa', 'he', 'ur', 'ps', 'sd', 'ug', 'yi']).has(language) ? 'rtl' : 'ltr';
}

export function resolveLocale(
  preferred: readonly string[],
  supported: readonly string[],
  fallback: string,
): string {
  if (!supported.includes(fallback)) throw new Error('Fallback locale is not supported');
  for (const requested of preferred) {
    let canonical: string;
    try {
      canonical = Intl.getCanonicalLocales(requested)[0];
    } catch {
      continue;
    }
    const exact = supported.find((locale) => locale.toLowerCase() === canonical.toLowerCase());
    if (exact) return exact;
    const language = new Intl.Locale(canonical).language;
    const match = supported.find((locale) => {
      try {
        return new Intl.Locale(locale).language === language;
      } catch {
        return false;
      }
    });
    if (match) return match;
  }
  return fallback;
}
export function formatNumber(value: number, locale: string, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(locale, options).format(value);
}
export function formatDate(
  value: Date | number,
  locale: string,
  options?: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat(locale, options).format(value);
}
