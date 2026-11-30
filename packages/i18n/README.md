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
