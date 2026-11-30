import IntlMessageFormat from 'intl-messageformat';
import type { PrimitiveType } from 'intl-messageformat';
/** Compile application-owned ICU messages once. Results are plain text for normal React rendering. */
export function createIcuTranslator(locale: string, messages: Readonly<Record<string, string>>) {
  const compiled = new Map(
    Object.entries(messages).map(([key, message]) => [
      key,
      new IntlMessageFormat(message, locale, undefined, { ignoreTag: true }),
    ]),
  );
  return (key: string, values?: Record<string, PrimitiveType>): string => {
    const message = compiled.get(key);
    return message ? String(message.format(values)) : key;
  };
}
