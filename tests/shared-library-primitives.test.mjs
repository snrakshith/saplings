import { describe, expect, it, vi } from 'vitest';
import { camelCase, currency, Decimal, slugify } from '@saplings/utils';
import lodash from '@saplings/utils/lodash';
import { customAlphabet, nanoid } from '@saplings/utils/nanoid';
import { nanoid as fixtureId } from '@saplings/utils/nanoid/non-secure';
import bcrypt from '@saplings/security-primitives/bcrypt';
import cors from '@saplings/security-primitives/cors';
import DOMPurify from '@saplings/security-primitives/dompurify';

describe('shared utility primitives', () => {
  it('transliterates and normalizes strings', () => {
    expect(slugify('Déjà Vu!', { lower: true, strict: true })).toBe('deja-vu');
    expect(camelCase(['hello', 'WORLD'], { preserveConsecutiveUppercase: true })).toBe(
      'helloWORLD',
    );
  });

  it('preserves currency precision and allocates minor units', () => {
    expect(currency(0.1).add(0.2).intValue).toBe(30);
    expect(
      currency(1)
        .distribute(3)
        .map((amount) => amount.intValue),
    ).toEqual([34, 33, 33]);
    expect(new Decimal('9007199254740993').plus('0.1').toString()).toBe('9007199254740993.1');
  });

  it('supports full Lodash chaining and deep equality', () => {
    expect(
      lodash
        .chain([1, 2, 3, 4])
        .filter((n) => n % 2 === 0)
        .map((n) => n * 2)
        .value(),
    ).toEqual([4, 8]);
    expect(lodash.isEqual({ nested: [1, 2] }, { nested: [1, 2] })).toBe(true);
  });

  it('provides secure and explicitly non-secure ID APIs', () => {
    const ids = Array.from({ length: 128 }, () => nanoid());
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[A-Za-z0-9_-]{21}$/.test(id))).toBe(true);
    expect(customAlphabet('0123456789', 12)()).toMatch(/^\d{12}$/);
    expect(fixtureId(8)).toHaveLength(8);
  });
});

describe('security primitives', () => {
  it('hashes and verifies passwords using bcrypt', async () => {
    const hash = await bcrypt.hash('test-password', 4);
    expect(await bcrypt.compare('test-password', hash)).toBe(true);
    expect(await bcrypt.compare('wrong-password', hash)).toBe(false);
    expect(bcrypt.truncates('a'.repeat(73))).toBe(true);
  });

  it('handles allowed origin preflight without invoking the application', () => {
    const headers = new Map();
    const res = {
      statusCode: 200,
      setHeader: (key, value) => headers.set(key.toLowerCase(), value),
      getHeader: (key) => headers.get(key.toLowerCase()),
      end: vi.fn(),
    };
    const next = vi.fn();
    cors({ origin: 'https://app.example.com', credentials: true })(
      { method: 'OPTIONS', headers: { origin: 'https://app.example.com' } },
      res,
      next,
    );
    expect(res.statusCode).toBe(204);
    expect(headers.get('access-control-allow-origin')).toBe('https://app.example.com');
    expect(headers.get('access-control-allow-credentials')).toBe('true');
    expect(next).not.toHaveBeenCalled();
    expect(res.end).toHaveBeenCalledOnce();
  });

  it('does not claim DOM sanitization support without a DOM', () => {
    expect(typeof DOMPurify).toBe('function');
    expect(DOMPurify.isSupported).toBe(false);
  });
});
