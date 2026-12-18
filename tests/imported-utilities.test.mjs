import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import Chance from '@saplings/utils/chance';
import createError from '@saplings/utils/http-errors';

// Vitest transforms ESM imports for coverage, whereas createRequire uses Node's
// native module cache. Check both entry points together in a native process.
function assertNativeIdentity(packageName) {
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      [
        "import assert from 'node:assert/strict';",
        "import { createRequire } from 'node:module';",
        'const require = createRequire(import.meta.url);',
        'const name = process.argv[1];',
        'assert.equal((await import(name)).default, require(name));',
      ].join('\n'),
      packageName,
    ],
    { stdio: 'pipe' },
  );
}

describe('Saplings HTTP errors', () => {
  it('preserves the callable factory and named and numeric constructors', () => {
    const error = createError(404, 'Missing');
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(createError.HttpError);
    expect(error).toBeInstanceOf(createError.NotFound);
    expect(error).toMatchObject({
      status: 404,
      statusCode: 404,
      expose: true,
      message: 'Missing',
    });
    expect(createError[404]).toBe(createError.NotFound);
    expect(new createError.Forbidden().status).toBe(403);
  });

  it('preserves server-error exposure, unknown codes and error identity', () => {
    expect(createError(500).expose).toBe(false);
    expect(createError(599).status).toBe(599);
    expect(createError(499).statusCode).toBe(499);
    const native = new Error('Original');
    expect(createError(422, native, { headers: { 'retry-after': '5' } })).toBe(native);
    expect(native).toMatchObject({ status: 422, headers: { 'retry-after': '5' } });
    expect(createError.isHttpError(native)).toBe(true);
    expect(createError.isHttpError(new Error())).toBe(false);
    expect(createError.isHttpError(null)).toBe(false);
  });

  it('uses the same implementation for CommonJS and ESM', () => {
    assertNativeIdentity('@saplings/utils/http-errors');
  });
});

describe('Saplings Chance', () => {
  it('reproduces seeded sequences and supports the callable constructor', () => {
    const a = new Chance('fixture');
    const b = Chance('fixture');
    expect(a.n(a.integer, 20, { min: 1, max: 100 })).toEqual(
      b.n(b.integer, 20, { min: 1, max: 100 }),
    );
    expect(a.name()).toBe(b.name());
  });

  it('generates bounded values, synthetic contact details and selections', () => {
    const chance = new Chance(42);
    expect(chance.integer({ min: 7, max: 7 })).toBe(7);
    expect(chance.email({ domain: 'example.test' })).toMatch(/@example\.test$/);
    expect(chance.guid()).toMatch(/^[\da-f-]{36}$/i);
    expect(chance.string({ length: 16 })).toHaveLength(16);
    expect(['a', 'b']).toContain(chance.pickone(['a', 'b']));
    expect(new Set(chance.pickset([1, 2, 3], 3)).size).toBe(3);
    expect(chance.date({ year: 2024 }).getFullYear()).toBe(2024);
    expect(chance.bool({ likelihood: 100 })).toBe(true);
  });

  it('supports custom random generators and CommonJS', () => {
    expect(new Chance(() => 0.5).random()).toBe(0.5);
    assertNativeIdentity('@saplings/utils/chance');
  });
});
