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
  refreshSessionSeconds = 0,
  issuerSessionLogout = false,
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
    typeof identity.revokeToken !== 'function' ||
    !Number.isInteger(refreshSessionSeconds) ||
    refreshSessionSeconds < 0 ||
    refreshSessionSeconds > 28800 ||
    (refreshSessionSeconds > 0 && typeof identity.refresh !== 'function') ||
    typeof issuerSessionLogout !== 'boolean' ||
    (issuerSessionLogout && typeof identity.revokeClientSession !== 'function')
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
  const collection = 'project-browser-sessions';
  const tokenTtl = (result) => Math.min(900, Math.floor(result?.expires_in));
  const usableRefresh = (token) =>
    typeof token === 'string' && token.length > 0 && token.length <= 16384;
  async function revoke(row, issuerLogout = false) {
    const tokens = [
      ...(row.refresh ? [open(row.refresh, row.id + ':refresh')] : []),
      open(row.token, row.id),
    ];
    let issuerFailed = false;
    if (issuerLogout && issuerSessionLogout) {
      try {
        await identity.revokeClientSession({ clientId, clientSecret, token: tokens[0] });
      } catch {
        issuerFailed = true;
      }
    }
    const results = await Promise.allSettled(
      tokens.map((token) => identity.revokeToken({ clientId, clientSecret, token })),
    );
    if (issuerFailed || results.some((result) => result.status === 'rejected'))
      throw new Error('Issuer revocation unavailable');
  }
  async function accessToken(req) {
    const raw = cookie(req, sessionCookie);
    if (!raw) return;
    const id = digest(raw);
    const row = await store.get(tenantId, collection, id);
    const now = Date.now();
    if (!row || row.expiresAt <= now) return;
    if ((row.accessExpiresAt ?? row.expiresAt) > now) return open(row.token, id);
    if (!row.refresh || !refreshSessionSeconds) return;
    const claim = random();
    const acquired = await store.transaction(tenantId, async (tx) => {
      const current = await tx.get(tenantId, collection, id);
      if (!current || current.expiresAt <= Date.now()) return;
      if ((current.accessExpiresAt ?? current.expiresAt) > Date.now())
        return { current, ready: true };
      if (!current.refresh) return;
      if (current.refreshClaim) {
        // Never reuse an ambiguously consumed rotating refresh token after a crash.
        if (Date.now() - current.refreshStartedAt > 15000) return;
        throw Object.assign(new Error('Session refresh in progress'), { status: 503 });
      }
      await tx.put(tenantId, collection, {
        ...current,
        refreshClaim: claim,
        refreshStartedAt: Date.now(),
      });
      return { current, ready: false };
    });
    if (!acquired) return;
    if (acquired.ready) return open(acquired.current.token, id);
    let result;
    try {
      result = await identity.refresh({
        clientId,
        clientSecret,
        refreshToken: open(acquired.current.refresh, id + ':refresh'),
      });
      const ttl = tokenTtl(result);
      const actor = await authenticate(result.access_token);
      if (
        !Number.isFinite(ttl) ||
        ttl < 1 ||
        !actor ||
        actor.actorId !== acquired.current.actorId ||
        actor.tenantId !== tenantId ||
        !usableRefresh(result.refresh_token)
      )
        throw new Error('Refresh rejected');
      const saved = await store.transaction(tenantId, async (tx) => {
        const current = await tx.get(tenantId, collection, id);
        if (!current || current.refreshClaim !== claim || current.expiresAt <= Date.now())
          return false;
        await tx.put(tenantId, collection, {
          id,
          actorId: current.actorId,
          expiresAt: current.expiresAt,
          accessExpiresAt: Math.min(current.expiresAt, Date.now() + ttl * 1000),
          token: seal(result.access_token, id),
          refresh: seal(result.refresh_token, id + ':refresh'),
        });
        return true;
      });
      if (saved) return result.access_token;
    } catch {
      // Reauthentication is required after a failed/ambiguous rotation.
      await store.transaction(tenantId, async (tx) => {
        const current = await tx.get(tenantId, collection, id);
        if (current?.refreshClaim === claim) await tx.delete(tenantId, collection, id);
      });
    }
    // Logout or expiry may have won the race. Never resurrect a deleted session.
    const tokens = [result?.refresh_token, result?.access_token].filter(usableRefresh);
    await Promise.allSettled(
      tokens.map((token) => identity.revokeToken({ clientId, clientSecret, token })),
    );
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
        const ttl = tokenTtl(result);
        const actor = await authenticate(result.access_token);
        if (!Number.isFinite(ttl) || ttl < 1 || !actor || actor.tenantId !== tenantId)
          return reply(401, { error: 'Invalid sign-in' });
        const old = cookie(req, sessionCookie);
        if (old) {
          const prior = await take(collection, digest(old));
          if (prior) await revoke(prior).catch(() => undefined);
        }
        const session = random();
        const id = digest(session);
        const canRefresh = refreshSessionSeconds > 0 && usableRefresh(result.refresh_token);
        const sessionTtl = canRefresh ? refreshSessionSeconds : ttl;
        const expiresAt = Date.now() + sessionTtl * 1000;
        await store.put(tenantId, collection, {
          id,
          actorId: actor.actorId,
          expiresAt,
          accessExpiresAt: Math.min(expiresAt, Date.now() + ttl * 1000),
          token: seal(result.access_token, id),
          ...(canRefresh ? { refresh: seal(result.refresh_token, id + ':refresh') } : {}),
        });
        setCookie(res, sessionCookie, session, sessionTtl);
        return redirect(res, '/');
      }
      if (req.method === 'POST' && path.pathname === '/api/auth/logout') {
        if (req.headers.origin !== origin) return reply(403, { error: 'Forbidden' });
        const raw = cookie(req, sessionCookie);
        const row = raw && (await take('project-browser-sessions', digest(raw)));
        setCookie(res, sessionCookie, '', 0);
        if (row && row.expiresAt > Date.now()) {
          try {
            await revoke(row, true);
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
