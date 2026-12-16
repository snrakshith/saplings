import { createHash, randomBytes } from 'node:crypto';
import { authorizationCodeClient } from '../../../../packages/sdk/dist/kingsman/index.js';
import { enterpriseAuthenticator } from '../../src/server/middleware/enterprise-auth.ts';
import { createFaultPlan } from './faults.mjs';

/** Stateful transport fixture for the actual PKCE and introspection clients. */
export function createIdentityFixture(redirectUri = 'http://127.0.0.1:4178/auth/callback') {
  const issuer = 'https://identity.example.invalid';
  const settings = {
    authorizationEndpoint: issuer + '/authorize',
    tokenEndpoint: issuer + '/token',
    clientId: 'fixture-console',
    redirectUri,
  };
  const codes = new Map();
  const tokens = new Map();
  const faults = createFaultPlan();
  const random = () => randomBytes(32).toString('base64url');
  const digest = (value) => createHash('sha256').update(value).digest('base64url');
  const reject = () => Response.json({ error: 'invalid_grant' }, { status: 400 });
  let clock = Math.floor(Date.now() / 1000);
  async function send(url, init) {
    faults.checkpoint('identity.transport', 'before');
    const endpoint = String(url);
    if (
      init.method !== 'POST' ||
      init.redirect !== 'error' ||
      !(init.body instanceof URLSearchParams)
    )
      return reject();
    const body = init.body;
    if (endpoint === settings.tokenEndpoint) {
      const code = body.get('code');
      const attempt = codes.get(code);
      if (
        !attempt ||
        attempt.expires <= clock ||
        body.get('grant_type') !== 'authorization_code' ||
        body.get('client_id') !== settings.clientId ||
        body.get('redirect_uri') !== redirectUri ||
        digest(body.get('code_verifier') ?? '') !== attempt.challenge
      )
        return reject();
      codes.delete(code);
      const token = random();
      tokens.set(token, {
        active: true,
        iss: issuer,
        sub: attempt.subject,
        aud: 'fixture-console',
        exp: clock + 300,
        token_type: 'Bearer',
      });
      return Response.json({ access_token: token, token_type: 'Bearer', expires_in: 300 });
    }
    if (endpoint === issuer + '/introspect') {
      const row = tokens.get(body.get('token'));
      return Response.json(row && row.active && row.exp > clock ? row : { active: false });
    }
    throw Error('Unknown identity fixture endpoint');
  }
  const client = authorizationCodeClient(settings, send);
  const authenticate = enterpriseAuthenticator(
    {
      endpoint: issuer + '/introspect',
      issuer,
      audience: 'fixture-console',
      clientId: settings.clientId,
      clientSecret: 'fixture-only',
      grants: [
        {
          subject: 'fixture-user',
          id: 'fixture-user',
          role: 'viewer',
          projects: ['fixture-portal'],
          environments: ['development'],
        },
      ],
    },
    send,
  );
  return {
    mode: 'mock',
    settings,
    client,
    authenticate,
    send,
    faults,
    issueCode(authorizationUrl, subject = 'fixture-user') {
      const url = new URL(authorizationUrl);
      const challenge = url.searchParams.get('code_challenge');
      if (
        url.origin + url.pathname !== settings.authorizationEndpoint ||
        url.searchParams.get('client_id') !== settings.clientId ||
        url.searchParams.get('redirect_uri') !== redirectUri ||
        url.searchParams.get('code_challenge_method') !== 'S256' ||
        !challenge
      )
        throw Error('Invalid fixture authorization request');
      const code = random();
      codes.set(code, { challenge, subject, expires: clock + 60 });
      return code;
    },
    revoke(token) {
      tokens.delete(token);
    },
    advance(seconds) {
      clock += seconds;
    },
  };
}
