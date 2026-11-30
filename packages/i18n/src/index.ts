export type Message = string | Readonly<Record<string, string>>;
export type Messages = Readonly<Record<string, Message>>;
export function createTranslator(locale: string, messages: Messages, fallback: Messages = {}) {
  const plurals = new Intl.PluralRules(locale);
  return (key: string, variables: Readonly<Record<string, string | number>> = {}) => {
    const entry = Object.hasOwn(messages, key)
      ? messages[key]
      : Object.hasOwn(fallback, key)
        ? fallback[key]
        : undefined;
    if (entry === undefined) return key;
    const template =
      typeof entry === 'string'
        ? entry
        : (entry[typeof variables.count === 'number' ? plurals.select(variables.count) : 'other'] ??
          entry.other);
    if (template === undefined) return key;
    return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, name: string) =>
      Object.hasOwn(variables, name) ? String(variables[name]) : match,
    );
  };
}
export function textDirection(locale: string): 'ltr' | 'rtl' {
  const language = new Intl.Locale(locale).language;
  return new Set(['ar', 'fa', 'he', 'ur', 'ps', 'sd', 'ug', 'yi']).has(language) ? 'rtl' : 'ltr';
}
