import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as utils from '@saplings/utils';
import * as security from '@saplings/security-primitives';
import lodash from '@saplings/utils/lodash';
import { marked } from '@saplings/utils/marked';
import { RRule } from '@saplings/utils/rrule';
import QRCode from '@saplings/utils/qrcode';
import dayjs from '@saplings/utils/dayjs';
import { nanoid } from '@saplings/utils/nanoid';
import bcrypt from '@saplings/security-primitives/bcrypt';
import cors from '@saplings/security-primitives/cors';
import jwt from '@saplings/security-primitives/jwt';
import helmet from '@saplings/security-primitives/helmet';
import DOMPurify from '@saplings/security-primitives/dompurify';

describe('consolidated package entry points', () => {
  it('exposes all eleven utility library families', async () => {
    for (const name of [
      'slugify',
      'currency',
      'Decimal',
      'camelCase',
      'marked',
      'RRule',
      'dayjs',
      'nanoid',
    ]) {
      expect(typeof utils[name]).toBe('function');
    }
    expect(utils.lodash).toBe(lodash);
    expect(utils.marked).toBe(marked);
    expect(utils.RRule).toBe(RRule);
    expect(utils.rrule.RRule).toBe(RRule);
    expect(utils.dayjs).toBe(dayjs);
    expect(utils.nanoid).toBe(nanoid);
    expect(utils.QRCode).toBe(QRCode);
    expect(utils.qrcode).toBe(QRCode);
    expect(typeof utils.search.search).toBe('function');
    expect(await utils.QRCode.toString('root export', { type: 'svg' })).toContain('<svg');
  });

  it('exposes all five security library families', () => {
    expect(security.bcrypt).toBe(bcrypt);
    expect(security.bcryptjs).toBe(bcrypt);
    expect(security.cors).toBe(cors);
    expect(security.jwt).toBe(jwt);
    expect(security.jsonwebtoken).toBe(jwt);
    expect(security.helmet).toBe(helmet);
    expect(security.DOMPurify).toBe(DOMPurify);
    expect(security.dompurify).toBe(DOMPurify);
  });

  it('keeps direct module directories and only the package-root license', () => {
    const packages = {
      utils: [
        'camelcase',
        'currency',
        'dayjs',
        'decimal',
        'lodash',
        'marked',
        'nanoid',
        'qrcode',
        'rrule',
        'search',
        'slugify',
      ],
      'security-primitives': ['bcrypt', 'cors', 'dompurify', 'helmet', 'jwt'],
    };
    for (const [name, modules] of Object.entries(packages)) {
      const root = new URL('../packages/' + name + '/', import.meta.url);
      const src = new URL('src/', root);
      expect(existsSync(new URL('vendor/', src))).toBe(false);
      const actual = readdirSync(src, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
      expect(actual).toEqual(modules);
      const files = readdirSync(src, { recursive: true });
      expect(files.filter((file) => /(?:^|[/\\])licen[cs]e(?:\.[^/\\]+)?$/i.test(file))).toEqual(
        [],
      );
      const license = readFileSync(new URL('LICENSE', root), 'utf8');
      for (const module of modules) {
        expect(license).toContain('/src/' + module + '/');
      }
      const dist = new URL('dist/', root);
      expect(
        readdirSync(dist, { recursive: true }).filter((file) =>
          /(?:^|[/\\])licen[cs]e(?:\.[^/\\]+)?$/i.test(file),
        ),
      ).toEqual([]);
    }
  });
});
