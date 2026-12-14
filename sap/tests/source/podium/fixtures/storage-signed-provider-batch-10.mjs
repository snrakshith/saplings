import { createHmac, timingSafeEqual } from 'node:crypto';

/** Deterministic, in-memory provider simulation. Never use its key or URLs in production. */
export function signedStorageFixture(clock, signingKey = Buffer.alloc(32, 7)) {
  const records = new Map();
  const grants = new Map();
  const receipts = new Map();
  const address = (ctx, key) => JSON.stringify([ctx.tenantId, key]);
  const operation = (ctx, id) => JSON.stringify([ctx.tenantId, id]);
  const signature = (payload) => createHmac('sha256', signingKey).update(payload).digest();
  const sign = (claims) => {
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return (
      'https://storage.fixture.invalid/' + payload + '.' + signature(payload).toString('base64url')
    );
  };
  function verify(ctx, url, action) {
    const parsed = new URL(url);
    if (parsed.origin !== 'https://storage.fixture.invalid' || parsed.search || parsed.hash)
      throw Error('Invalid authorization');
    const [payload, proof, extra] = parsed.pathname.slice(1).split('.');
    if (
      !payload ||
      !proof ||
      extra !== undefined ||
      !/^[\w-]+$/.test(payload) ||
      !/^[\w-]+$/.test(proof)
    )
      throw Error('Invalid authorization');
    const mac = Buffer.from(proof, 'base64url');
    if (mac.length !== 32 || !timingSafeEqual(signature(payload), mac))
      throw Error('Invalid authorization');
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (
      claims.action !== action ||
      claims.tenant !== ctx.tenantId ||
      claims.actor !== ctx.actorId ||
      claims.expiresAt <= clock()
    )
      throw Error('Authorization scope or expiry rejected');
    return claims;
  }
  const faults = { sign: false, head: false, beforeDelete: false, afterDelete: false };
  let deleteCalls = 0;
  const provider = {
    async head(ctx, key) {
      if (faults.head) throw Error('head timeout');
      const row = records.get(address(ctx, key));
      if (row)
        return {
          version: row.version,
          bytes: row.data.byteLength,
          legalHold: row.legalHold,
          retainedUntil: row.retainedUntil,
        };
    },
    async issueUpload(ctx, row) {
      if (faults.sign) throw Error('sign timeout');
      const token = operation(ctx, row.id);
      if (row.expiresAt <= clock() || grants.has(token) || records.has(address(ctx, row.key)))
        throw Error('Upload unavailable');
      const claims = {
        action: 'upload',
        tenant: ctx.tenantId,
        actor: ctx.actorId,
        key: row.key,
        id: row.id,
        bytes: row.bytes,
        contentType: row.contentType,
        expiresAt: row.expiresAt,
      };
      grants.set(token, { ...claims, used: false });
      return {
        url: sign(claims),
        expiresAt: row.expiresAt,
        headers: { 'content-type': row.contentType, 'content-length': String(row.bytes) },
      };
    },
    async inspectUpload(ctx, row) {
      const grant = grants.get(operation(ctx, row.id));
      const stored = records.get(address(ctx, row.key));
      if (stored?.uploadId === row.id)
        return {
          status: 'complete',
          version: stored.version,
          bytes: stored.data.byteLength,
          contentType: stored.contentType,
        };
      if (clock() >= row.expiresAt && !stored && !grant?.used) return { status: 'failed' };
      return { status: 'pending' };
    },
    async issueDownload(ctx, key, version, expiresAt) {
      if (records.get(address(ctx, key))?.version !== version || expiresAt <= clock())
        throw Error('Object unavailable');
      return {
        url: sign({
          action: 'download',
          tenant: ctx.tenantId,
          actor: ctx.actorId,
          key,
          version,
          expiresAt,
        }),
        expiresAt,
      };
    },
    async deleteIfVersion(ctx, key, version, id) {
      deleteCalls++;
      const token = operation(ctx, id);
      if (receipts.has(token)) throw Error('Operation already dispatched');
      const row = records.get(address(ctx, key));
      if (
        faults.beforeDelete ||
        !row ||
        row.version !== version ||
        row.legalHold ||
        row.retainedUntil > clock()
      ) {
        receipts.set(token, 'not-deleted');
        throw Error('Conditional deletion denied');
      }
      records.delete(address(ctx, key));
      receipts.set(token, 'deleted');
      if (faults.afterDelete) throw Error('timeout after deletion');
    },
    async inspectDeletion(ctx, key, version, id) {
      return receipts.get(operation(ctx, id)) ?? 'pending';
    },
  };
  return {
    provider,
    faults,
    deleteCalls: () => deleteCalls,
    upload(ctx, url, data, contentType) {
      const c = verify(ctx, url, 'upload');
      const grant = grants.get(operation(ctx, c.id));
      const target = address(ctx, c.key);
      if (
        !grant ||
        grant.used ||
        records.has(target) ||
        !(data instanceof Uint8Array) ||
        data.byteLength !== c.bytes ||
        contentType !== c.contentType
      )
        throw Error('Upload policy rejected');
      grant.used = true;
      records.set(target, {
        uploadId: c.id,
        version: 'version-' + c.id,
        data: new Uint8Array(data),
        contentType,
        legalHold: false,
        retainedUntil: 0,
      });
    },
    download(ctx, url) {
      const c = verify(ctx, url, 'download');
      const row = records.get(address(ctx, c.key));
      if (!row || row.version !== c.version) throw Error('Object unavailable');
      return new Uint8Array(row.data);
    },
    setProtection(ctx, key, protection) {
      const row = records.get(address(ctx, key));
      if (!row) throw Error('Object unavailable');
      row.legalHold = protection.legalHold;
      row.retainedUntil = protection.retainedUntil;
    },
  };
}
