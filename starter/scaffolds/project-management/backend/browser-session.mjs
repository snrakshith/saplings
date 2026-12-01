import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const flowCookie = '__Host-project-flow';
const sessionCookie = '__Host-project-session';
const random = () => randomBytes(32).toString('base64url');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const valid = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
function cookie(req, name) {
  const matches = (req.headers.cookie ?? '')
    .split(';')
    .map((item) => item.trim())
    .filter((item) => item.startsWith(name + '='));
  const value = matches.length === 1 ? matches[0].slice(name.length + 1) : undefined;
  return valid(value) ? value : undefined;
}
function setCookie(res, name, value, maxAge) {
  const previous = res.getHeader('Set-Cookie') ?? [];
  res.setHeader('Set-Cookie', [
    ...previous,
    name + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + maxAge,
  ]);
}
const redirect = (res, location) => {
  res.writeHead(303, { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
  res.end();
};

export function createBrowserSession({
  store,
  authorization,
  authenticate,
  origin,
  encryptionKey,
  clientSecret,
}) {
  const { identity, tenantId, clientId, requiredScope } = authorization;
  const url = new URL(origin);
  const endpoint = new URL(identity.discovery().authorization_endpoint);
  if (
    url.protocol !== 'https:' ||
    url.origin !== origin ||
    endpoint.protocol !== 'https:' ||
    endpoint.origin !== new URL(identity.issuer).origin ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    !Buffer.isBuffer(encryptionKey) ||
    encryptionKey.length !== 32 ||
    typeof clientSecret !== 'string' ||
    !clientSecret ||
    typeof identity.exchangeCode !== 'function' ||
    typeof identity.revokeToken !== 'function'
  )
    throw new Error('Trusted HTTPS origins, confidential client and 32-byte session key required');
  const callback = origin + '/api/auth/callback';
  const key = Buffer.from(encryptionKey);
  const seal = (token, id) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(id));
    return Buffer.concat([
      iv,
      cipher.update(token, 'utf8'),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString('base64url');
  };
  const open = (value, id) => {
    const data = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    decipher.setAAD(Buffer.from(id));
    decipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString(
      'utf8',
    );
  };
  const take = (collection, id) =>
    store.transaction(tenantId, async (tx) => {
      const row = await tx.get(tenantId, collection, id);
      if (row) await tx.delete(tenantId, collection, id);
      return row;
    });
  async function accessToken(req) {
    const raw = cookie(req, sessionCookie);
    if (!raw) return;
    const id = digest(raw);
    const row = await store.get(tenantId, 'project-browser-sessions', id);
    if (!row || row.expiresAt <= Date.now()) return;
    return open(row.token, id);
  }
  return {
    origin,
    accessToken,
    async handle(req, res, reply) {
      const path = new URL(req.url, origin);
      if (req.method === 'GET' && path.pathname === '/api/auth/login') {
        if (req.headers['sec-fetch-site'] === 'cross-site')
          return reply(403, { error: 'Forbidden' });
        const flow = random();
        const state = random();
        const verifier = random();
        await store.put(tenantId, 'project-browser-flows', {
          id: digest(flow),
          state,
          verifier,
          expiresAt: Date.now() + 300000,
        });
        setCookie(res, flowCookie, flow, 300);
        const target = new URL(endpoint);
        target.search = new URLSearchParams({
          response_type: 'code',
          client_id: clientId,
          redirect_uri: callback,
          scope: requiredScope === 'openid' ? 'openid' : 'openid ' + requiredScope,
          state,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256',
        }).toString();
        return redirect(res, target.href);
      }
      if (req.method === 'GET' && path.pathname === '/api/auth/callback') {
        const flow = cookie(req, flowCookie);
        setCookie(res, flowCookie, '', 0);
        const state = path.searchParams.get('state');
        const code = path.searchParams.get('code');
        const row = flow && (await take('project-browser-flows', digest(flow)));
        if (
          !row ||
          row.expiresAt <= Date.now() ||
          path.searchParams.getAll('state').length !== 1 ||
          path.searchParams.getAll('code').length !== 1 ||
          !valid(state) ||
          !timingSafeEqual(Buffer.from(row.state), Buffer.from(state)) ||
          !code ||
          code.length > 4096
        )
          return reply(401, { error: 'Invalid sign-in' });
        let result;
        try {
          result = await identity.exchangeCode({
            clientId,
            clientSecret,
            code,
            redirectUri: callback,
            codeVerifier: row.verifier,
          });
        } catch {
          return reply(401, { error: 'Invalid sign-in' });
        }
        const ttl = Math.min(900, Math.floor(result.expires_in));
        if (!Number.isFinite(ttl) || ttl < 1 || !(await authenticate(result.access_token)))
          return reply(401, { error: 'Invalid sign-in' });
        const old = cookie(req, sessionCookie);
        if (old) await take('project-browser-sessions', digest(old));
        const session = random();
        const id = digest(session);
        await store.put(tenantId, 'project-browser-sessions', {
          id,
          expiresAt: Date.now() + ttl * 1000,
          token: seal(result.access_token, id),
        });
        setCookie(res, sessionCookie, session, ttl);
        return redirect(res, '/');
      }
      if (req.method === 'POST' && path.pathname === '/api/auth/logout') {
        if (req.headers.origin !== origin) return reply(403, { error: 'Forbidden' });
        const raw = cookie(req, sessionCookie);
        const row = raw && (await take('project-browser-sessions', digest(raw)));
        setCookie(res, sessionCookie, '', 0);
        if (row && row.expiresAt > Date.now()) {
          try {
            await identity.revokeToken({ clientId, clientSecret, token: open(row.token, row.id) });
          } catch {
            return reply(503, { error: 'Local session closed; issuer revocation unavailable' });
          }
        }
        return reply(200, { signedOut: true });
      }
      return reply(404, { error: 'Not found' });
    },
  };
}
