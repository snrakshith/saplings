import type { Messages } from './types.js';

const keyPattern = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,199}$/;

/** Parse bounded, flat catalogs without accepting executable or prototype-bearing data. */
export function parseMessageCatalog(source: string): Messages {
  if (typeof source !== 'string' || source.length > 200_000)
    throw Error('Catalog exceeds the supported size');
  const value: unknown = JSON.parse(source);
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Expected a message catalog object');
  const entries = Object.entries(value);
  if (entries.length > 1000) throw Error('Too many messages');
  const validKey = (key: string) =>
    keyPattern.test(key) &&
    !key.split(/[.-]/).some((part) => ['__proto__', 'prototype', 'constructor'].includes(part));
  const validText = (text: unknown): text is string =>
    typeof text === 'string' &&
    text.length <= 4000 &&
    !/[{}]/.test(text.replace(/\{[A-Za-z0-9_]+\}/g, ''));
  for (const [key, message] of entries) {
    if (!validKey(key)) throw Error('Invalid message key');
    if (validText(message)) continue;
    if (!message || typeof message !== 'object' || Array.isArray(message))
      throw Error('Invalid message');
    const variants = Object.entries(message);
    if (
      !Object.hasOwn(message, 'other') ||
      variants.length > 6 ||
      variants.some(
        ([name, text]) =>
          !['zero', 'one', 'two', 'few', 'many', 'other'].includes(name) || !validText(text),
      )
    )
      throw Error('Invalid plural message');
  }
  return value as Messages;
}

function placeholders(message: Messages[string]): string[] {
  const templates = typeof message === 'string' ? [message] : Object.values(message);
  return [
    ...new Set(
      templates.flatMap((text) =>
        Array.from(text.matchAll(/\{([A-Za-z0-9_]+)\}/g), (match) => match[1]),
      ),
    ),
  ].sort();
}

function compatible(base: Messages[string], target: Messages[string]) {
  const same = (a: string, b: string) =>
    JSON.stringify(placeholders(a)) === JSON.stringify(placeholders(b));
  if (typeof base === 'string') return typeof target === 'string' && same(base, target);
  if (typeof target === 'string') return false;
  return Object.entries(target).every(([variant, value]) =>
    same(base[variant as keyof typeof base] ?? base.other, value),
  );
}

/** Deterministic translation coverage and placeholder compatibility for flat catalogs. */
export function auditMessageCatalog(base: Messages, translated: Messages) {
  const keys = Object.keys(base).sort();
  const missing = keys.filter((key) => !Object.hasOwn(translated, key));
  const extra = Object.keys(translated)
    .filter((key) => !Object.hasOwn(base, key))
    .sort();
  const incompatible = keys.filter(
    (key) => Object.hasOwn(translated, key) && !compatible(base[key], translated[key]),
  );
  const empty = keys.filter((key) => {
    if (!Object.hasOwn(translated, key)) return false;
    const value = translated[key];
    return (typeof value === 'string' ? [value] : Object.values(value)).some(
      (text) => !text.trim(),
    );
  });
  const valid = keys.length - new Set([...missing, ...incompatible, ...empty]).size;
  return { total: keys.length, valid, missing, extra, incompatible, empty };
}
