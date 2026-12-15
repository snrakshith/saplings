import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { marked, Marked } from '@saplings/utils/marked';
import { RRule, RRuleSet, rrulestr } from '@saplings/utils/rrule';
import QRCode from '@saplings/utils/qrcode';
import BrowserQRCode from '@saplings/utils/qrcode/browser';
import toSJIS from '@saplings/utils/qrcode/to-sjis';
import jwt from '@saplings/security-primitives/jwt';
import helmet from '@saplings/security-primitives/helmet';

describe('remaining shared utility imports', () => {
  it('parses GFM and supports isolated Marked instances', async () => {
    expect(await marked('# Hello')).toContain('<h1>Hello</h1>');
    expect(await marked('~~old~~')).toContain('<del>old</del>');
    const parser = new Marked({ async: true });
    expect(await parser.parse('**bold**')).toContain('<strong>bold</strong>');
  });

  it('preserves inline link labels and comments after regex hardening', async () => {
    expect(await marked('Read [a nested [label]](https://example.com).')).toContain(
      '<a href="https://example.com">a nested [label]</a>',
    );
    expect(await marked('[`a]b`](https://example.com)')).toContain(
      '<a href="https://example.com"><code>a]b</code></a>',
    );
    expect(await marked('a <!-- comment --> b')).toContain('<!-- comment -->');
    const label = 'a'.repeat(2048);
    expect(await marked('[' + label + '](https://example.com)')).toContain(label + '</a>');
    expect(await marked('[ref][id]\n\n[id]: https://example.com')).toContain(
      '<a href="https://example.com">ref</a>',
    );
  });

  it('preserves Markdown link captures and rejects malformed link candidates', async () => {
    expect(await marked('[`one` and `two`](https://example.com "title")')).toContain(
      '<a href="https://example.com" title="title"><code>one</code> and <code>two</code></a>',
    );
    expect(await marked('![`a]b`](https://example.com "title")')).toContain(
      '<img src="https://example.com" alt="a]b" title="title">',
    );
    expect(await marked('*[`a]b`][id]*\n\n[id]: https://example.com')).toContain(
      '<em><a href="https://example.com"><code>a]b</code></a></em>',
    );
    expect(await marked('[``](https://example.com)')).toContain(
      '<a href="https://example.com">``</a>',
    );
    const malformed = '[' + '`a` '.repeat(128) + '](/docs "unterminated)';
    expect(await marked(malformed)).not.toContain('<a href=');
  });

  it('scans long link labels without recursive regex backtracking', async () => {
    const text = '`x` '.repeat(2000);
    const malformed = '[' + text + '](/docs "unterminated)';
    expect(await marked(malformed)).not.toContain('<a href=');
    expect(await marked('[' + text + '](/docs)')).toContain('<a href="/docs">');
    expect(await marked('[ref [nested [label]]][id]\n\n[id]: /docs')).toContain(
      '<a href="/docs">ref [nested [label]]</a>',
    );
    expect(await marked('**[one][id]** and *[two][id]*\n\n[id]: /docs')).toContain(
      '<strong><a href="/docs">one</a></strong> and <em><a href="/docs">two</a></em>',
    );
    expect(await marked('[label](/docs)', { pedantic: true })).toContain(
      '<a href="/docs">label</a>',
    );
  });

  it('expands recurring rules and exclusions deterministically', () => {
    const start = new Date('2026-01-06T09:00:00Z');
    const rule = new RRule({
      freq: RRule.WEEKLY,
      byweekday: RRule.TU,
      dtstart: start,
      count: 3,
    });
    expect(rule.all().map((date) => date.toISOString())).toEqual([
      '2026-01-06T09:00:00.000Z',
      '2026-01-13T09:00:00.000Z',
      '2026-01-20T09:00:00.000Z',
    ]);
    const parsed = rrulestr('FREQ=WEEKLY;COUNT=3;BYDAY=TU', { dtstart: start });
    expect(parsed.all()).toEqual(rule.all());
    const set = new RRuleSet();
    set.rrule(rule);
    set.exdate(start);
    expect(set.all()).toHaveLength(2);
  });

  it('renders QR matrices, PNG and SVG using the original encoders', async () => {
    const text = 'https://example.com';
    const matrix = QRCode.create(text, { errorCorrectionLevel: 'H' });
    expect(matrix.modules.size).toBeGreaterThanOrEqual(21);
    expect(matrix.modules.data.length).toBe(matrix.modules.size ** 2);
    const png = await QRCode.toBuffer(text);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(await QRCode.toString(text, { type: 'svg' })).toContain('<svg');
    expect(await BrowserQRCode.toString(text)).toContain('<svg');
    expect(QRCode.create('漢字', { toSJISFunc: toSJIS }).segments[0].mode.id).toBe('Kanji');
  });

  it('loads Day.js plugins and locales against the same native package core', () => {
    const fixture = fileURLToPath(
      new URL('./fixtures/dayjs-native-regression.mjs', import.meta.url),
    );
    for (const TZ of ['UTC', 'America/Los_Angeles', 'Asia/Kolkata']) {
      execFileSync(process.execPath, [fixture], {
        env: { ...process.env, TZ },
        stdio: 'pipe',
      });
    }
  });
});

describe('remaining security primitive imports', () => {
  it('signs and verifies JWT claims and rejects invalid tokens', () => {
    const key = randomBytes(32);
    const options = { algorithms: ['HS256'], issuer: 'test-issuer', audience: 'test-api' };
    const token = jwt.sign({ sub: 'user-1' }, key, {
      algorithm: 'HS256',
      issuer: 'test-issuer',
      audience: 'test-api',
      expiresIn: '5m',
    });
    expect(jwt.verify(token, key, options).sub).toBe('user-1');
    expect(() => jwt.verify(token, randomBytes(32), options)).toThrow();
    expect(() => jwt.verify(token, key, { ...options, audience: 'another-api' })).toThrow();
    expect(() => jwt.verify(token, key, { algorithms: ['HS512'] })).toThrow();
    const expired = jwt.sign({ exp: 1 }, key, { algorithm: 'HS256' });
    expect(() => jwt.verify(expired, key, { algorithms: ['HS256'] })).toThrow(
      jwt.TokenExpiredError,
    );
  });

  it('applies the standard Helmet header set and supports explicit overrides', () => {
    const headers = new Map([['x-powered-by', 'test']]);
    const req = { headers: {}, url: '/' };
    const res = {
      setHeader: (name, value) => headers.set(name.toLowerCase(), value),
      removeHeader: (name) => headers.delete(name.toLowerCase()),
      getHeader: (name) => headers.get(name.toLowerCase()),
    };
    const next = vi.fn();
    helmet({ referrerPolicy: { policy: 'no-referrer' } })(req, res, next);
    expect(next).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledWith();
    expect(headers.has('x-powered-by')).toBe(false);
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('referrer-policy')).toBe('no-referrer');
    expect(headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(headers.get('strict-transport-security')).toContain('max-age=');
  });
});
