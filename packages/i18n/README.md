# @saplings/i18n

Translation lookup, interpolation, plural selection and basic text direction.

## Install

```bash
npm install @saplings/i18n
```

## Quick start

```ts
import { createTranslator, textDirection } from '@saplings/i18n';

const t = createTranslator('en', { welcome: 'Hello, {name}', items: { one: '{count} item', other: '{count} items' } });
console.log(t('welcome', { name: 'Ada' }), t('items', { count: 2 }), textDirection('en'));
```

## API and operational notes

Missing keys fall back to the fallback catalog and then the key. Plurals use Intl.PluralRules. Interpolation returns plain text, not HTML escaping or a rich-message parser. Direction covers common RTL languages; applications should validate locale-specific scripts and accessibility.

## Validation

Run the workspace build and `pnpm test` after making changes. Confirm application-specific behavior and accessibility in the consuming environment.

## Locale selection and formatting

```ts
import { resolveLocale, formatNumber, formatDate } from '@saplings/i18n';

const locale = resolveLocale(['fr-CA', 'en'], ['en', 'fr'], 'en');
console.log(formatNumber(1200, locale));
console.log(formatDate(new Date('2026-01-01T00:00:00Z'), locale, { timeZone: 'UTC' }));
```

Locale resolution tries an exact supported tag, then a matching language, then
the required supported fallback. Number and date formatting use the runtime's
`Intl` implementation.

## Script selection and ICU messages

```ts
import { localize, createIcuTranslator } from '@saplings/i18n';
const page = localize(['zh-Hant-HK'], { en: { title: 'Orders' }, 'zh-Hant': {} }, 'en');
const title = page.t('title');
const t = createIcuTranslator('en', { items: '{n, plural, one {# item} other {# items}}' });
t('items', { n: 2 }); // '2 items'
```

Set the document language and direction from `page.locale` and `page.dir`. Fallback messages use the fallback language’s plural rules. ICU catalogs support select, plural, ordinal, date and number formatting. Compile trusted catalogs once per locale and render their results as text.

## Localize a dashboard

1. Maintain catalogs for supported locales and use resolveLocale with a known fallback. Pass the selected locale and time zone when formatting numbers and dates.
2. Use translation keys for labels and plural forms for counts. Render messages as text rather than injecting HTML; application authors own rich content sanitization.
3. Apply textDirection at the layout level and check bidirectional content and missing translations. Test plural forms, fallback and locale changes.

## Catalog validation and coverage

Use `parseMessageCatalog(json)` to validate bounded flat string/plural messages and `auditMessageCatalog(source, target)` to report missing, extra, empty and placeholder-incompatible keys. This audit targets the package's flat message format; it is not a full ICU AST validator. Use `localize` for locale resolution and fallback rendering.
