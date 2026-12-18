import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Gateway, IdentityPlatform, harbor, kingsman, miner } from '@saplings/sdk';
import * as harborModule from '@saplings/sdk/harbor';
import * as kingsmanModule from '@saplings/sdk/kingsman';
import * as minerModule from '@saplings/sdk/miner';
import { createMinerClient } from '@saplings/sdk/miner/browser';
import { Chance, createHttpError } from '@saplings/utils';
import ChanceModule from '@saplings/utils/chance';
import HttpErrors from '@saplings/utils/http-errors';
import { bcrypt, jwt, helmet, cors, DOMPurify } from '@saplings/security';
import * as primitives from '@saplings/security/primitives';

describe('single-package consolidation', () => {
  it('shares implementation identity across SDK facade and module exports', () => {
    expect(Gateway).toBe(harborModule.Gateway);
    expect(IdentityPlatform).toBe(kingsmanModule.IdentityPlatform);
    expect(harbor.Gateway).toBe(harborModule.Gateway);
    expect(kingsman.IdentityPlatform).toBe(kingsmanModule.IdentityPlatform);
    expect(miner.createMiner).toBe(minerModule.createMiner);
    expect(typeof createMinerClient).toBe('function');
  });

  it('shares utility and security implementation identity', () => {
    expect(Chance).toBe(ChanceModule);
    expect(createHttpError).toBe(HttpErrors);
    expect(primitives.bcrypt).toBe(bcrypt);
    expect(primitives.jwt).toBe(jwt);
    expect(primitives.helmet).toBe(helmet);
    expect(primitives.cors).toBe(cors);
    expect(primitives.DOMPurify).toBe(DOMPurify);
  });

  it('removes all retired workspace package manifests', () => {
    for (const name of [
      'chance',
      'http-errors',
      'security-primitives',
      'harbor',
      'kingsman',
      'miner',
    ]) {
      expect(existsSync(new URL('../packages/' + name + '/package.json', import.meta.url))).toBe(
        false,
      );
    }
  });
});
