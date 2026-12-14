import * as client from 'openid-client';
import type { Db, Collection } from 'mongodb';
import { issueToken, digestToken } from './credentials.ts';
import { HttpError } from '../app/errors.ts';
import type { IdentityRepository } from './repository.ts';
import type { Transaction } from '../db/transaction.ts';

interface Pending { digest: string; browserDigest: string; tenantId: string; nonce: string; verifier: string; expiresAt: Date }
export interface OidcProvider {
  issuer: string;
  authorize(state: string, nonce: string, verifier: string): Promise<string>;
  exchange(code: string, state: string, nonce: string, verifier: string): Promise<string>;
}
export async function configureOidc(env: NodeJS.ProcessEnv, transport?: client.DiscoveryRequestOptions[typeof client.customFetch]): Promise<OidcProvider | undefined> {
  const issuer = env.SAP_OIDC_ISSUER;
  if (!issuer) return undefined;
  const id = env.SAP_OIDC_CLIENT_ID;
  const secret = env.SAP_OIDC_CLIENT_SECRET;
  const redirect = env.SAP_OIDC_REDIRECT_URI;
  if (!id || !secret || !redirect) throw new Error('Incomplete SAP OIDC configuration');
  const issuerUrl = new URL(issuer);
  const redirectUrl = new URL(redirect);
  if (issuerUrl.protocol !== 'https:' || issuerUrl.username || issuerUrl.password || issuerUrl.search || issuerUrl.hash ||
      !['https:', 'http:'].includes(redirectUrl.protocol) || (redirectUrl.protocol === 'http:' && !['127.0.0.1', 'localhost'].includes(redirectUrl.hostname)) ||
      redirectUrl.username || redirectUrl.password || redirectUrl.search || redirectUrl.hash || redirectUrl.pathname !== '/oidc/callback') throw new Error('Invalid SAP OIDC endpoints');
  const config = await client.discovery(issuerUrl, id, secret, undefined, { execute: [client.enableNonRepudiationChecks], timeout: 10, ...(transport ? { [client.customFetch]: transport } : {}) });
  if (!config.serverMetadata().supportsPKCE()) throw new Error('OIDC issuer must support S256 PKCE');
  return {
    issuer: config.serverMetadata().issuer,
    async authorize(state, nonce, verifier) {
      return client.buildAuthorizationUrl(config, { redirect_uri: redirect, scope: 'openid', response_type: 'code',
        state, nonce, code_challenge: await client.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256' }).href;
    },
    async exchange(code, state, nonce, verifier) {
      const url = new URL(redirect);
      url.searchParams.set('code', code);
      url.searchParams.set('state', state);
      const result = await client.authorizationCodeGrant(config, url, { expectedState: state, expectedNonce: nonce, pkceCodeVerifier: verifier, idTokenExpected: true });
      const claims = result.claims();
      if (!claims || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255 || claims.iss !== config.serverMetadata().issuer) throw new HttpError(401, 'oidc_invalid_identity');
      return claims.sub;
    },
  };
}
export class OidcService {
  readonly pending: Collection<Pending>;
  readonly provider: OidcProvider;
  readonly identity: IdentityRepository;
  readonly transaction: Transaction;
  constructor(db: Db, provider: OidcProvider, identity: IdentityRepository, transaction: Transaction) {
    this.pending = db.collection<Pending>('sap_oidc_pending');
    this.provider = provider;
    this.identity = identity;
    this.transaction = transaction;
  }
  async initialize() {
    await this.pending.createIndex({ digest: 1 }, { unique: true });
    await this.pending.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  }
  async start(tenantId: string, browserProof: string) {
    // Uniform response for unknown tenants; only prelinked, active accounts can finish.
    const state = issueToken(), nonce = issueToken(), verifier = issueToken();
    const url = await this.provider.authorize(state, nonce, verifier);
    await this.pending.insertOne({ digest: await digestToken(state), browserDigest: await digestToken(browserProof), tenantId, nonce, verifier, expiresAt: new Date(Date.now() + 5 * 60_000) });
    return { url };
  }
  async finish(code: string, state: string, browserProof: string) {
    const pending = await this.pending.findOneAndDelete({ digest: await digestToken(state), browserDigest: await digestToken(browserProof), expiresAt: { $gt: new Date() } });
    if (!pending) throw new HttpError(401, 'oidc_invalid_state');
    let subject: string;
    try { subject = await this.provider.exchange(code, state, pending.nonce, pending.verifier); }
    catch { throw new HttpError(401, 'oidc_exchange_failed'); }
    const result = await this.transaction(() => this.identity.loginOidc(pending.tenantId, this.provider.issuer, subject));
    if (!result) throw new HttpError(401, 'oidc_account_not_linked');
    return result;
  }
}
