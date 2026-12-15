import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { marked, Marked } from '@saplings/utils/marked';
import { RRule, RRuleSet, rrulestr } from '@saplings/utils/rrule';
import QRCode from '@saplings/utils/qrcode';
import BrowserQRCode from '@saplings/utils/qrcode/browser';
import toSJIS from '@saplings/utils/qrcode/to-sjis';
import dayjs from '@saplings/utils/dayjs';
import utc from '@saplings/utils/dayjs/plugin/utc';
import timezone from '@saplings/utils/dayjs/plugin/timezone';
import customParseFormat from '@saplings/utils/dayjs/plugin/customParseFormat';
import '@saplings/utils/dayjs/locale/fr';
import jwt from '@saplings/security-primitives/jwt';
import helmet from '@saplings/security-primitives/helmet';

describe('remaining shared utility imports', () => {
  it('parses GFM and supports isolated Marked instances', async () => {
    expect(await marked('# Hello')).toContain('<h1>Hello</h1>');
    expect(await marked('~~old~~')).toContain('<del>old</del>');
    const parser = new Marked({ async: true });
    expect(await parser.parse('**bold**')).toContain('<strong>bold</strong>');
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

  it('loads Day.js plugins and locales against the same core', () => {
    dayjs.extend(utc);
    dayjs.extend(timezone);
    dayjs.extend(customParseFormat);
    expect(dayjs('2026-01-31').add(1, 'month').format('YYYY-MM-DD')).toBe('2026-02-28');
    expect(dayjs('31/02/2026', 'DD/MM/YYYY', true).isValid()).toBe(false);
    expect(dayjs.utc('2026-01-01T00:00:00Z').tz('Asia/Kolkata').format('HH:mm Z')).toBe(
      '05:30 +05:30',
    );
    const instant = dayjs.utc('2026-01-01T00:00:00Z');
    const india = instant.tz('Asia/Kolkata');
    expect(india.utcOffset()).toBe(330);
    expect(india.valueOf()).toBe(instant.valueOf());
    expect(instant.tz('America/New_York').format('YYYY-MM-DD HH:mm Z')).toBe(
      '2025-12-31 19:00 -05:00',
    );
    expect(dayjs.utc('2026-07-01T00:00:00Z').tz('America/New_York').utcOffset()).toBe(-240);
    expect(dayjs('2026-01-01').locale('fr').format('MMMM')).toBe('janvier');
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
