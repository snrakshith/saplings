export function textDirection(locale: string): 'ltr' | 'rtl' {
  const parsed = new Intl.Locale(locale);
  const candidate = parsed as Intl.Locale & {
    getTextInfo?: () => { direction: string };
    textInfo?: { direction: string };
  };
  const info = candidate.getTextInfo?.() ?? candidate.textInfo;
  if (info?.direction === 'rtl' || info?.direction === 'ltr') return info.direction;
  const script = parsed.maximize().script;
  return script && new Set(['Arab', 'Hebr', 'Thaa', 'Nkoo', 'Adlm', 'Syrc', 'Rohg']).has(script)
    ? 'rtl'
    : 'ltr';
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
    const exact = supported.find((locale) => {
      try {
        return Intl.getCanonicalLocales(locale)[0] === canonical;
      } catch {
        return false;
      }
    });
    if (exact) return exact;
    const desired = new Intl.Locale(canonical).maximize();
    const sameRegion = supported.find((tag) => {
      try {
        const candidate = new Intl.Locale(tag).maximize();
        return (
          candidate.language === desired.language &&
          candidate.script === desired.script &&
          candidate.region === desired.region
        );
      } catch {
        return false;
      }
    });
    if (sameRegion) return sameRegion;
    const sameScript = supported.find((tag) => {
      try {
        const candidate = new Intl.Locale(tag).maximize();
        return candidate.language === desired.language && candidate.script === desired.script;
      } catch {
        return false;
      }
    });
    if (sameScript) return sameScript;
    const language = desired.language;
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
