import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

const domains = ['all', 'documents', 'reports', 'attachments', 'exports'];
const contentTypes = new Set([
  'application/pdf',
  'application/json',
  'text/plain',
  'image/png',
  'image/jpeg',
]);
const maxBytes = 10 * 1024 * 1024;
const natural = (n) => Number.isSafeInteger(n) && n >= 0;
const fail = (message, status = 409) => {
  throw Object.assign(Error(message), { status });
};
const id = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const principal = (v) => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
const version = (v) =>
  typeof v === 'string' && v.length > 0 && v.length <= 512 && !/[\x00-\x1f\x7f]/.test(v);
const object = (v) => v && typeof v === 'object' && !Array.isArray(v);
const digest = (v) => createHash('sha256').update(v).digest('hex');
const json = (v) => JSON.stringify(v);
const domainOf = (key) => {
  if (
    typeof key !== 'string' ||
    key.length > 512 ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key) ||
    key.split('/').some((p) => !p || p === '.' || p === '..') ||
    !key.includes('/') ||
    !domains.slice(1).includes(key.split('/')[0])
  )
    fail('Invalid object key', 400);
  return key.split('/')[0];
};
function origin(value) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    fail('HTTPS origin required', 400);
  return url.origin;
}
function policy(raw) {
  if (!object(raw) || Object.keys(raw).length !== domains.length)
    fail('Invalid native quota policy', 400);
  return Object.fromEntries(
    domains.map((d) => {
      const v = raw[d];
      if (!object(v) || Object.keys(v).length !== 2 || !natural(v.bytes) || !natural(v.count))
        fail('Invalid native quota policy', 400);
      return [d, { bytes: v.bytes, count: v.count }];
    }),
  );
}
const quotaDigest = (limits) =>
  digest(json(['storage-quota-v1', domains.map((d) => [d, limits[d].bytes, limits[d].count])]));
function sameScope(a, b) {
  return (
    object(a) &&
    Object.keys(a).length === 3 &&
    a.projectId === b.projectId &&
    a.tenantId === b.tenantId &&
    a.environment === b.environment
  );
}
function grantRow(row, actor) {
  if (
    !object(row) ||
    !id(row.id) ||
    !principal(row.requestedBy) ||
    row.status !== 'reserved' ||
    row.requestedBy !== actor ||
    !natural(row.bytes) ||
    row.bytes < 1 ||
    row.bytes > maxBytes ||
    !contentTypes.has(row.contentType) ||
    !natural(row.expiresAt) ||
    domainOf(row.key) !== row.domain
  )
    fail('Invalid upload reservation', 400);
  return {
    id: row.id,
    key: row.key,
    domain: row.domain,
    actor: row.requestedBy,
    bytes: row.bytes,
    contentType: row.contentType,
    expiresAt: row.expiresAt,
  };
}
function sameGrant(row, g) {
  return (
    row &&
    row.id === g.id &&
    row.key === g.key &&
    row.domain === g.domain &&
    row.actor === g.actor &&
    row.bytes === g.bytes &&
    row.content_type === g.contentType &&
    row.expires_at === g.expiresAt
  );
}
const recovery = 'starter-storage-recovery';
// Legacy objects used to be private to their Starter actor. Do not broaden read access on import.
function legacyOwner(key) {
  if (typeof key !== 'string' || !key.startsWith('documents/legacy/')) return undefined;
  const match =
    /^documents\/legacy\/([A-Za-z0-9_-]{1,172})\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.txt$/.exec(
      key,
    );
  if (!match) fail('Invalid legacy object key', 400);
  const owner = Buffer.from(match[1], 'base64url').toString('utf8');
  if (
    !principal(owner) ||
    owner === recovery ||
    Buffer.from(owner).toString('base64url') !== match[1]
  )
    fail('Invalid legacy object owner', 400);
  return owner;
}
const actions = [
  'head',
  'issue-upload',
  'inspect-upload',
  'issue-download',
  'delete-if-version',
  'inspect-deletion',
];
function actorPolicy(raw) {
  if (!object(raw) || Object.keys(raw).length < 1 || Object.keys(raw).length > 1000)
    fail('Explicit broker actor policy required', 400);
  const rules = new Map();
  for (const actor of Object.keys(raw).sort()) {
    const row = raw[actor];
    if (
      !principal(actor) ||
      actor === recovery ||
      !object(row) ||
      Object.keys(row).some((k) => !['domains', 'actions', 'legacyOwners'].includes(k)) ||
      !Array.isArray(row.domains) ||
      !row.domains.length ||
      row.domains.some((d) => !domains.slice(1).includes(d)) ||
      !Array.isArray(row.actions) ||
      !row.actions.length ||
      row.actions.some((a) => !actions.includes(a)) ||
      (row.legacyOwners !== undefined &&
        (!Array.isArray(row.legacyOwners) ||
          row.legacyOwners.length > 1000 ||
          row.legacyOwners.some((o) => !principal(o) || o === recovery)))
    )
      fail('Invalid broker actor policy', 400);
    rules.set(actor, {
      domains: [...new Set(row.domains)].sort(),
      actions: [...new Set(row.actions)].sort(),
      ...(row.legacyOwners !== undefined && {
        legacyOwners: [...new Set(row.legacyOwners)].sort(),
      }),
    });
  }
  return rules;
}

/** Real bounded object provider. Bytes, grants, quota and receipts share SQLite transactions.
 * One exclusive scope per local database. Not S3, HA storage, or privileged-admin WORM. */
export function openNativeStorageBroker(options) {
  const { database, namespace, clock = Date.now } = options;
  const suppliedScope = options.scope;
  if (!object(suppliedScope) || Object.keys(suppliedScope).length !== 3)
    fail('Invalid broker scope', 400);
  const scope = Object.freeze({
    projectId: suppliedScope.projectId,
    tenantId: suppliedScope.tenantId,
    environment: suppliedScope.environment,
  });
  if (
    typeof database !== 'string' ||
    !database ||
    !principal(namespace) ||
    !object(scope) ||
    !sameScope(scope, scope) ||
    ![scope.projectId, scope.tenantId, scope.environment].every(principal)
  )
    fail('Invalid broker configuration', 400);
  const limits = policy(options.limits),
    policyHash = quotaDigest(limits);
  const uploadOrigin = origin(options.uploadOrigin),
    downloadOrigin = origin(options.downloadOrigin);
  const key = Buffer.from(options.signingKey ?? []);
  if (key.length !== 32 || key.every((b) => b === 0))
    fail('Independent random signing key required', 400);
  const actorRules = actorPolicy(options.actorRules);
  const identity = json([
    scope.projectId,
    scope.tenantId,
    scope.environment,
    namespace,
    uploadOrigin,
    downloadOrigin,
    digest(json([...actorRules])),
  ]);
  const db = new DatabaseSync(database);
  const tx = (work) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  try {
    db.exec(
      'PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;',
    );
    db.exec(
      'CREATE TABLE IF NOT EXISTS broker_binding(id INTEGER PRIMARY KEY CHECK(id=1), identity TEXT NOT NULL, quota_digest TEXT NOT NULL, frozen TEXT) STRICT;' +
        'CREATE TABLE IF NOT EXISTS broker_objects(key TEXT PRIMARY KEY, domain TEXT NOT NULL, version TEXT NOT NULL UNIQUE, bytes INTEGER NOT NULL CHECK(bytes>0), content_type TEXT NOT NULL, sha256 TEXT NOT NULL, data BLOB NOT NULL CHECK(length(data)=bytes), legal_hold INTEGER NOT NULL DEFAULT 0 CHECK(legal_hold IN(0,1)), retained_until INTEGER NOT NULL DEFAULT 0 CHECK(retained_until>=0)) STRICT;' +
        "CREATE TABLE IF NOT EXISTS broker_uploads(id TEXT PRIMARY KEY, key TEXT NOT NULL, domain TEXT NOT NULL, actor TEXT NOT NULL, bytes INTEGER NOT NULL, content_type TEXT NOT NULL, expires_at INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN('pending','complete','failed')), version TEXT) STRICT;" +
        "CREATE UNIQUE INDEX IF NOT EXISTS broker_pending_key ON broker_uploads(key) WHERE status='pending';" +
        'CREATE INDEX IF NOT EXISTS broker_pending_expiry ON broker_uploads(status,expires_at);' +
        'CREATE INDEX IF NOT EXISTS broker_object_domain ON broker_objects(domain);' +
        'CREATE INDEX IF NOT EXISTS broker_upload_domain ON broker_uploads(status,domain);' +
        "CREATE TABLE IF NOT EXISTS broker_deletes(id TEXT PRIMARY KEY, key TEXT NOT NULL, version TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN('deleted','not-deleted'))) STRICT;",
    );
    tx(() => {
      run(
        'INSERT INTO broker_binding(id,identity,quota_digest) VALUES(1,?,?) ON CONFLICT(id) DO NOTHING',
        identity,
        policyHash,
      );
      const old = get('SELECT * FROM broker_binding WHERE id=1');
      if (old.identity !== identity || old.quota_digest !== policyHash)
        fail('Native broker binding or quota policy changed');
    });
  } catch (e) {
    db.close();
    throw e;
  }
  const binding = () => {
    const b = get('SELECT * FROM broker_binding WHERE id=1');
    if (!b || b.identity !== identity || b.quota_digest !== policyHash)
      fail('Native broker policy changed', 503);
    return b;
  };
  const writable = () => {
    if (binding().frozen !== null) fail('Native broker frozen for maintenance', 503);
  };
  const now = () => {
    const v = clock();
    if (!natural(v) || v > Number.MAX_SAFE_INTEGER - 300000) fail('Invalid broker clock', 503);
    return v;
  };
  const expire = (at) =>
    run("UPDATE broker_uploads SET status='failed' WHERE status='pending' AND expires_at<=?", at);
  function usage(d) {
    const suffix = d === 'all' ? '' : ' AND domain=?',
      args = d === 'all' ? [] : [d];
    const a = get(
      'SELECT coalesce(sum(bytes),0) AS bytes,count(*) AS count FROM broker_objects WHERE 1=1' +
        suffix,
      ...args,
    );
    const b = get(
      "SELECT coalesce(sum(bytes),0) AS bytes,count(*) AS count FROM broker_uploads WHERE status='pending'" +
        suffix,
      ...args,
    );
    if (![a.bytes, a.count, b.bytes, b.count, a.bytes + b.bytes, a.count + b.count].every(natural))
      fail('Invalid native usage', 503);
    return {
      id: d,
      bytes: a.bytes,
      count: a.count,
      reservedBytes: b.bytes,
      reservedCount: b.count,
    };
  }
  function fits(d, bytes, count, target = limits) {
    for (const scope of ['all', d]) {
      const row = usage(scope),
        lim = target[scope];
      if (
        !natural(row.bytes + row.reservedBytes + bytes) ||
        !natural(row.count + row.reservedCount + count) ||
        row.bytes + row.reservedBytes + bytes > lim.bytes ||
        row.count + row.reservedCount + count > lim.count
      )
        fail('Native quota exceeded', 413);
    }
  }
  const head = (key) =>
    get('SELECT version,bytes,legal_hold,retained_until FROM broker_objects WHERE key=?', key);
  const hmac = (payload) =>
    createHmac('sha256', key)
      .update(identity + '\0' + payload)
      .digest();
  function link(action, claims, expiresAt) {
    const payload = Buffer.from(json({ action, ...claims, expiresAt })).toString('base64url');
    return (
      (action === 'upload' ? uploadOrigin : downloadOrigin) +
      '/storage/' +
      payload +
      '.' +
      hmac(payload).toString('base64url')
    );
  }
  function verify(token, action) {
    if (typeof token !== 'string' || token.length > 4096 || !/^[\w-]+\.[\w-]+$/.test(token))
      fail('Invalid signed grant', 403);
    const [payload, proof] = token.split('.');
    const actual = Buffer.from(proof, 'base64url');
    if (actual.length !== 32 || !timingSafeEqual(hmac(payload), actual))
      fail('Invalid signed grant', 403);
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (claims.action !== action || !natural(claims.expiresAt) || claims.expiresAt <= now())
      fail('Expired or invalid signed grant', 403);
    return claims;
  }
  function control(envelope) {
    if (
      !object(envelope) ||
      !id(envelope.requestId) ||
      envelope.schema !== 'saplings-governed-storage-v1' ||
      envelope.namespace !== namespace ||
      !sameScope(envelope.scope, scope) ||
      !object(envelope.input) ||
      typeof envelope.action !== 'string'
    )
      fail('Invalid broker envelope', 400);
    const { requestId, schema, action, input, actor } = envelope;
    if (action === 'attest' ? actor !== undefined : !principal(actor))
      fail('Invalid broker actor', 403);
    if (actor === recovery && !['head', 'inspect-upload', 'inspect-deletion'].includes(action))
      fail('Recovery actor cannot dispatch writes', 403);
    if (action !== 'attest' && actor !== recovery) {
      const rule = actorRules.get(actor);
      if (!rule || !rule.actions.includes(action) || !rule.domains.includes(domainOf(input.key)))
        fail('Native object access denied', 403);
      const owner = legacyOwner(input.key);
      if (
        owner &&
        owner !== actor &&
        (!['head', 'delete-if-version', 'inspect-deletion'].includes(action) ||
          !rule.legacyOwners?.includes(owner))
      )
        fail('Legacy object access denied', 403);
    }
    let denied = false;
    const result = tx(() => {
      binding();
      const at = now();
      if (action === 'attest') {
        return {
          exclusiveNamespace: true,
          createOnly: true,
          exactSizeAndType: true,
          terminalEvidence: true,
          conditionalDelete: true,
          nativeProtection: true,
          empty:
            !get('SELECT 1 FROM broker_objects LIMIT 1') &&
            !get('SELECT 1 FROM broker_uploads LIMIT 1') &&
            !get('SELECT 1 FROM broker_deletes LIMIT 1'),
        };
      }
      if (action === 'head') {
        domainOf(input.key);
        const row = head(input.key);
        return row
          ? {
              version: row.version,
              bytes: row.bytes,
              legalHold: row.legal_hold === 1,
              retainedUntil: row.retained_until,
            }
          : null;
      }
      if (action === 'issue-upload') {
        writable();
        expire(at);
        const g = grantRow(input, actor);
        if (g.expiresAt <= at || g.expiresAt > at + 300000) fail('Invalid upload expiry', 400);
        const old = get('SELECT * FROM broker_uploads WHERE id=?', g.id);
        if (old) {
          if (!sameGrant(old, g) || old.status !== 'pending')
            fail('Upload operation changed or terminal');
        } else {
          if (
            head(g.key) ||
            get("SELECT 1 FROM broker_uploads WHERE key=? AND status='pending'", g.key)
          )
            fail('Object or reservation exists');
          fits(g.domain, g.bytes, 1);
          run(
            "INSERT INTO broker_uploads(id,key,domain,actor,bytes,content_type,expires_at,status) VALUES(?,?,?,?,?,?,?,'pending')",
            g.id,
            g.key,
            g.domain,
            g.actor,
            g.bytes,
            g.contentType,
            g.expiresAt,
          );
        }
        return {
          url: link('upload', { id: g.id }, g.expiresAt),
          expiresAt: g.expiresAt,
          headers: { 'content-type': g.contentType, 'if-none-match': '*' },
        };
      }
      if (action === 'inspect-upload') {
        const g = grantRow(input, input.requestedBy);
        if (actor !== g.actor && actor !== recovery) fail('Upload evidence scope mismatch', 403);
        const old = get('SELECT * FROM broker_uploads WHERE id=?', g.id);
        if (old && !sameGrant(old, g)) fail('Upload evidence identity mismatch');
        if (old?.status === 'complete')
          return {
            status: 'complete',
            version: old.version,
            bytes: old.bytes,
            contentType: old.content_type,
          };
        if (old?.status === 'failed') return { status: 'failed' };
        if (g.expiresAt <= at) {
          if (head(g.key)) return { status: 'pending' };
          if (old)
            run("UPDATE broker_uploads SET status='failed' WHERE id=? AND status='pending'", g.id);
          else
            run(
              "INSERT INTO broker_uploads(id,key,domain,actor,bytes,content_type,expires_at,status) VALUES(?,?,?,?,?,?,?,'failed')",
              g.id,
              g.key,
              g.domain,
              g.actor,
              g.bytes,
              g.contentType,
              g.expiresAt,
            );
          return { status: 'failed' };
        }
        return { status: 'pending' };
      }
      if (action === 'issue-download') {
        domainOf(input.key);
        if (
          !version(input.version) ||
          !natural(input.expiresAt) ||
          input.expiresAt <= at ||
          input.expiresAt > at + 60000 ||
          head(input.key)?.version !== input.version
        )
          fail('Object version unavailable');
        return {
          url: link('download', { key: input.key, version: input.version }, input.expiresAt),
          expiresAt: input.expiresAt,
          headers: {},
        };
      }
      if (action === 'delete-if-version' || action === 'inspect-deletion') {
        domainOf(input.key);
        if (!id(input.operation) || !version(input.version))
          fail('Invalid deletion operation', 400);
        const old = get('SELECT * FROM broker_deletes WHERE id=?', input.operation);
        if (old && (old.key !== input.key || old.version !== input.version))
          fail('Deletion receipt identity mismatch');
        if (action === 'inspect-deletion') {
          if (old) return old.status;
          // Fence a never-dispatched claim atomically: subsequent dispatch sees the
          // terminal receipt and cannot delete. Absence alone is not evidence.
          if (head(input.key)?.version !== input.version) return 'pending';
          run(
            "INSERT INTO broker_deletes VALUES(?,?,?,'not-deleted')",
            input.operation,
            input.key,
            input.version,
          );
          return 'not-deleted';
        }
        writable();
        if (old) {
          denied = old.status !== 'deleted';
          return { accepted: !denied };
        }
        const removed = run(
          'DELETE FROM broker_objects WHERE key=? AND version=? AND legal_hold=0 AND retained_until<=?',
          input.key,
          input.version,
          at,
        );
        const status = removed.changes === 1 ? 'deleted' : 'not-deleted';
        run(
          'INSERT INTO broker_deletes VALUES(?,?,?,?)',
          input.operation,
          input.key,
          input.version,
          status,
        );
        denied = status !== 'deleted';
        return { accepted: !denied };
      }
      fail('Unknown broker action', 400);
    });
    if (denied) fail('Conditional deletion denied');
    return { requestId, schema, scope: { ...scope }, namespace, action, result };
  }
  function upload(token, data, type, condition) {
    if (
      !(data instanceof Uint8Array) ||
      data.byteLength < 1 ||
      data.byteLength > maxBytes ||
      condition !== '*'
    )
      fail('Invalid upload body or create condition', 400);
    return tx(() => {
      writable();
      const at = now(),
        c = verify(token, 'upload');
      expire(at);
      const row = get('SELECT * FROM broker_uploads WHERE id=?', c.id);
      if (
        !row ||
        row.status !== 'pending' ||
        row.expires_at !== c.expiresAt ||
        row.expires_at <= at ||
        row.bytes !== data.byteLength ||
        row.content_type !== type ||
        head(row.key)
      )
        fail('Upload grant unavailable or body mismatch');
      fits(row.domain, 0, 0);
      const v = randomUUID(),
        hash = digest(data);
      run(
        'INSERT INTO broker_objects(key,domain,version,bytes,content_type,sha256,data) VALUES(?,?,?,?,?,?,?)',
        row.key,
        row.domain,
        v,
        row.bytes,
        row.content_type,
        hash,
        data,
      );
      run(
        "UPDATE broker_uploads SET status='complete',version=? WHERE id=? AND status='pending'",
        v,
        row.id,
      );
      return { version: v, sha256: hash };
    });
  }
  function download(token) {
    return tx(() => {
      binding();
      const c = verify(token, 'download');
      const row = get(
        'SELECT version,content_type,bytes,sha256,data FROM broker_objects WHERE key=? AND version=?',
        c.key,
        c.version,
      );
      if (!row) fail('Object version unavailable', 404);
      if (digest(row.data) !== row.sha256) fail('Native object integrity failure', 503);
      return {
        data: row.data,
        contentType: row.content_type,
        bytes: row.bytes,
        version: row.version,
      };
    });
  }
  // Trusted maintenance host only. No public hold or inventory mutation endpoint.
  function setProtection(key, expectedVersion, { legalHold, retainedUntil }) {
    domainOf(key);
    if (typeof legalHold !== 'boolean' || !natural(retainedUntil))
      fail('Invalid native protection', 400);
    return tx(() => {
      writable();
      const row = head(key);
      if (!row || row.version !== expectedVersion || retainedUntil < row.retained_until)
        fail('Protection version changed or retention would shorten');
      run(
        'UPDATE broker_objects SET legal_hold=?,retained_until=? WHERE key=? AND version=?',
        Number(legalHold),
        retainedUntil,
        key,
        expectedVersion,
      );
    });
  }
  function inventory() {
    const b = binding();
    if (!b.frozen) fail('Native inventory must be frozen');
    const rows = db
      .prepare(
        'SELECT key,domain,version,bytes,content_type AS contentType,sha256,legal_hold AS legalHold,retained_until AS retainedUntil FROM broker_objects ORDER BY key LIMIT 1001',
      )
      .all();
    if (rows.length > 1000) fail('Native inventory exceeds bounded migration size');
    const objects = rows.map((r) => ({ ...r, legalHold: r.legalHold === 1 }));
    let verifiedBytes = 0;
    for (const row of objects) {
      verifiedBytes += row.bytes;
      if (!natural(verifiedBytes) || verifiedBytes > 64 * 1024 * 1024)
        fail('Native inventory exceeds 64 MiB verification bound');
      const actual = get(
        'SELECT data FROM broker_objects WHERE key=? AND version=?',
        row.key,
        row.version,
      );
      if (!actual || actual.data.byteLength !== row.bytes || digest(actual.data) !== row.sha256)
        fail('Native inventory integrity failure', 503);
    }
    const usageRows = domains.map(usage);
    const evidence = {
      schema: 'saplings-native-inventory-v1',
      scope: { ...scope },
      namespace,
      freezeId: b.frozen,
      quotaDigest: policyHash,
      objects,
      usage: usageRows,
    };
    return { ...evidence, digest: digest(json(evidence)) };
  }
  function freezeInventory() {
    return tx(() => {
      const b = binding();
      expire(now());
      if (get("SELECT 1 FROM broker_uploads WHERE status='pending' LIMIT 1"))
        fail('Pending native grants must settle before freeze');
      if (!b.frozen) run('UPDATE broker_binding SET frozen=? WHERE id=1', randomUUID());
      return inventory();
    });
  }
  function frozenInventory() {
    return tx(inventory);
  }
  /** Offline import of actual historical bytes into a frozen, unused namespace.
   * Manifest digest must be reviewed out of band. Preserve source version and protection;
   * never infer them from a filename or overwrite an existing record. */
  function importInventory(expectedFrozenDigest, entries, expectedImportDigest) {
    if (!Array.isArray(entries) || entries.length < 1 || entries.length > 1000)
      fail('Invalid historical import size', 400);
    let total = 0;
    const prepared = entries
      .map((entry) => {
        if (
          !object(entry) ||
          !(entry.data instanceof Uint8Array) ||
          !version(entry.version) ||
          !contentTypes.has(entry.contentType) ||
          typeof entry.legalHold !== 'boolean' ||
          !natural(entry.retainedUntil) ||
          !natural(entry.bytes) ||
          entry.bytes < 1 ||
          entry.bytes > maxBytes ||
          entry.bytes !== entry.data.byteLength ||
          !/^[a-f0-9]{64}$/.test(entry.sha256) ||
          digest(entry.data) !== entry.sha256
        )
          fail('Historical object evidence mismatch', 400);
        const domain = domainOf(entry.key),
          owner = legacyOwner(entry.key);
        if (owner) {
          const rule = actorRules.get(owner);
          if (
            !rule ||
            !rule.domains.includes(domain) ||
            !rule.actions.includes('head') ||
            !rule.actions.includes('issue-download')
          )
            fail('Legacy owner needs explicit native read policy', 403);
        }
        total += entry.bytes;
        if (total > 64 * 1024 * 1024) fail('Historical import exceeds 64 MiB bound', 413);
        return {
          key: entry.key,
          domain,
          version: entry.version,
          bytes: entry.bytes,
          contentType: entry.contentType,
          sha256: entry.sha256,
          legalHold: entry.legalHold,
          retainedUntil: entry.retainedUntil,
          data: Buffer.from(entry.data),
        };
      })
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const manifest = prepared.map(({ data, ...r }) => r);
    if (
      new Set(manifest.map((r) => r.key)).size !== manifest.length ||
      new Set(manifest.map((r) => r.version)).size !== manifest.length ||
      digest(json(manifest)) !== expectedImportDigest
    )
      fail('Exact reviewed import manifest required');
    return tx(() => {
      const before = inventory();
      if (
        before.digest !== expectedFrozenDigest ||
        before.objects.length ||
        get('SELECT 1 FROM broker_uploads LIMIT 1') ||
        get('SELECT 1 FROM broker_deletes LIMIT 1')
      )
        fail('Historical import requires an unused frozen namespace');
      for (const row of prepared) {
        fits(row.domain, row.bytes, 1);
        run(
          'INSERT INTO broker_objects(key,domain,version,bytes,content_type,sha256,data,legal_hold,retained_until) VALUES(?,?,?,?,?,?,?,?,?)',
          row.key,
          row.domain,
          row.version,
          row.bytes,
          row.contentType,
          row.sha256,
          row.data,
          Number(row.legalHold),
          row.retainedUntil,
        );
      }
      return inventory();
    });
  }
  function resumeInventory(expectedDigest) {
    return tx(() => {
      if (inventory().digest !== expectedDigest) fail('Native inventory review changed');
      run('UPDATE broker_binding SET frozen=NULL WHERE id=1');
    });
  }
  /** Coordinated host-only policy change while frozen. Close old handles; reopen with
   * new config and reconcile the SDK policy before resuming. Old handles fail binding. */
  function migrateQuota(expectedDigest, next) {
    const target = policy(next),
      nextHash = quotaDigest(target);
    return tx(() => {
      if (inventory().digest !== expectedDigest || nextHash === policyHash)
        fail('Native quota review changed');
      for (const d of domains.slice(1)) fits(d, 0, 0, target);
      run('UPDATE broker_binding SET quota_digest=? WHERE id=1', nextHash);
      return nextHash;
    });
  }
  return {
    control,
    upload,
    download,
    setProtection,
    freezeInventory,
    frozenInventory,
    importInventory,
    resumeInventory,
    migrateQuota,
    close: () => db.close(),
  };
}
