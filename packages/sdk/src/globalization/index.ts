export interface LocaleContext {
  locale: string;
  timeZone: string;
  region: string;
  direction: 'ltr' | 'rtl';
}
export type Catalog = Record<string, Record<string, string>>;
export function resolveLocale(
  input: {
    user?: Partial<LocaleContext>;
    tenant?: Partial<LocaleContext>;
    defaults: LocaleContext;
  },
  supported: readonly string[],
): LocaleContext {
  const d = input.defaults;
  const locale =
    [input.user?.locale, input.tenant?.locale, d.locale].find((x) => x && supported.includes(x)) ??
    d.locale;
  const timeZone =
    [input.user?.timeZone, input.tenant?.timeZone, d.timeZone].find((x) => {
      if (!x) return false;
      try {
        new Intl.DateTimeFormat('en', { timeZone: x });
        return true;
      } catch {
        return false;
      }
    }) ?? 'UTC';
  const lang = locale.split('-')[0];
  return {
    locale,
    timeZone,
    region: input.user?.region ?? input.tenant?.region ?? d.region,
    direction: ['ar', 'he', 'fa', 'ur'].includes(lang) ? 'rtl' : 'ltr',
  };
}
export { I18n } from '@saplings/uikit/utils/i18n';
import { I18n } from '@saplings/uikit/utils/i18n';
export class Globalization {
  constructor(
    private readonly catalogs: Catalog,
    readonly fallbackLocale = 'en',
  ) {}
  private runtime(context: LocaleContext) {
    return new I18n({
      locale: context.locale,
      fallbackLocale: this.fallbackLocale,
      messages: structuredClone(this.catalogs),
      missingKey: (key) => {
        throw Error('Translation missing: ' + key);
      },
    });
  }
  message(key: string, context: LocaleContext, params: Record<string, string | number> = {}) {
    return this.runtime(context).t(key, params);
  }
  date(value: Date, context: LocaleContext) {
    return this.runtime(context).date(value, {
      timeZone: context.timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
  number(value: number, context: LocaleContext) {
    return this.runtime(context).number(value);
  }
  money(value: number, currency: string, context: LocaleContext) {
    return this.runtime(context).currency(value, currency);
  }
  compare(a: string, b: string, context: LocaleContext) {
    return new Intl.Collator(context.locale, { sensitivity: 'base' }).compare(a, b);
  }
}
