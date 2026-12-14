import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { definitions, validateObservation } from './policy.mjs';
import { verifyBatch, artifactDigest, policyDigest } from './verify.mjs';
import { githubArtifact, localArtifact } from './probes.mjs';

const now = Date.parse('2026-12-06T00:00:00.000Z'),
  timestamp = new Date(now).toISOString();
const hash = (b) => 'sha256:' + createHash('sha256').update(b).digest('hex');
const payloadHash = (v) => hash(JSON.stringify(v));
const pair = () => generateKeyPairSync('ed25519');
const pub = (k) => k.publicKey.export({ format: 'pem', type: 'spki' }).toString();
const signed = (payload, k) => ({
  payload,
  signature: sign(null, Buffer.from(JSON.stringify(payload)), k.privateKey).toString('base64url'),
});
const scope = {
  repository: 'example/repo',
  commit: 'a'.repeat(40),
  environment: 'staging',
  environmentId: 'staging-eu-1',
  project: 'app',
  tenant: 'synthetic-tenant',
  campaign: 'acceptance-001',
};
const defaults = {
  artifactDigest: '',
  artifactId: '42',
  issuer: 'https://identity.example',
  hostname: 'staging.example',
  minCertificateDays: 14,
  maxRecoveryMs: 1000,
  maxRpoMs: 0,
  destinationId: 'backup-prod',
  backupDigest: '',
  eventId: 'event-001',
  revision: 2,
  configDigest: 'sha256:' + 'c'.repeat(64),
  account: '123456789012',
  region: 'eu-west-1',
  resourceId: 'resource-1',
  imageDigest: 'sha256:' + 'd'.repeat(64),
  workload: 'api',
  minReadyReplicas: 2,
  reference: 'secret-reference',
  previousVersion: 'v1',
  version: 'v2',
  correlation: 'trace-01',
  minRequests: 100,
  minDurationMs: 1000,
  maxP95Ms: 500,
  maxErrorBps: 50,
  adapterId: 's3',
  provider: 'aws',
  contractVersion: '1.0',
};
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), 'batch37-'));
  try {
    const store = async (b) => {
      const d = hash(b);
      await writeFile(join(root, d.slice(7) + '.evidence'), b, { mode: 0o600 });
      return d;
    };
    const binary = Buffer.from('synthetic artifact bytes'),
      backup = Buffer.from('synthetic encrypted backup bytes');
    const artifactDigest = await store(binary),
      backupDigest = await store(backup);
    const config = {
      schema: 'saplings-batch37-policy-v1',
      repository: scope.repository,
      commit: scope.commit,
      campaign: scope.campaign,
      maxAgeMs: 3600000,
      tasks: {},
    };
    const bundle = { schema: 'saplings-batch37-bundle-v1', cases: [] };
    const keys = {};
    for (const [task, sources] of Object.entries(definitions)) {
      const target = {
        ...scope,
        environment: ['IDP-05-054', 'IDP-09-051'].includes(task) ? 'production' : 'staging',
      };
      const expected = Object.fromEntries(
        [
          ...new Set(
            Object.values(sources)
              .flatMap(Object.values)
              .filter((r) => /^[\$<>]/.test(r))
              .map((r) => r.slice(1)),
          ),
        ].map((k) => [k, { ...defaults, artifactDigest, backupDigest }[k]]),
      );
      const reviewKey = pair(),
        sourceKeys = Object.fromEntries(Object.keys(sources).map((s) => [s, pair()]));
      keys[task] = { reviewKey, sourceKeys };
      config.tasks[task] = {
        scope: target,
        expected,
        sources: Object.fromEntries(Object.entries(sourceKeys).map(([s, k]) => [s, pub(k)])),
        reviewer: pub(reviewKey),
      };
      const observations = [];
      for (const [source, rules] of Object.entries(sources)) {
        const measurement = Object.fromEntries(
          Object.entries(rules).map(([k, v]) => [
            k,
            v[0] === '@'
              ? target[v.slice(1)]
              : /^[\$<>]/.test(v)
                ? expected[v.slice(1)]
                : v === 'true'
                  ? true
                  : v === 'tls'
                    ? 'TLSv1.3'
                    : v === '0'
                      ? 0
                      : k === 'bytes'
                        ? binary.length
                        : 1,
          ]),
        );
        const evidence =
          source === 'artifact'
            ? artifactDigest
            : task === 'IDP-05-055' && source === 'destination'
              ? backupDigest
              : await store(Buffer.from(task + ' ' + source));
        const p = {
          schema: 'saplings-batch37-observation-v1',
          mode: 'live',
          taskId: task,
          source,
          scope: target,
          observedAt: timestamp,
          measurement,
          artifactSha256: evidence,
        };
        observations.push(signed(p, sourceKeys[source]));
      }
      const review = signed(
        {
          schema: 'saplings-batch37-review-v1',
          taskId: task,
          scope: target,
          reviewedAt: timestamp,
          policyDigest: policyDigest(config.tasks[task]),
          observations: Object.fromEntries(
            observations.map((x) => [x.payload.source, payloadHash(x.payload)]),
          ),
          decision: 'accepted',
        },
        reviewKey,
      );
      bundle.cases.push({ taskId: task, observations, review });
    }
    await run({ root, config, bundle, keys });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
const resultFor = (r, id) => r.results.find((x) => x.taskId === id);
test('all 15 synthetic signed contracts pass policy, not live certification', () =>
  fixture(async ({ root, config, bundle }) => {
    const result = await verifyBatch(config, bundle, root, { now });
    assert.equal(result.decision, 'EVIDENCE_VALIDATED_REQUIRES_RELEASE_APPROVAL');
    assert.equal(result.results.length, 15);
    assert.equal(
      result.results.reduce((n, x) => n + x.sourceCount, 0),
      35,
    );
  }));
test('missing, tampered, replayed, stale and mismatched evidence fail closed', () =>
  fixture(async ({ root, config, bundle, keys }) => {
    const task = 'IDP-03-051';
    const run = (b) => verifyBatch(config, b, root, { now });
    const change = (fn) => {
      const b = structuredClone(bundle);
      fn(
        b.cases.find((x) => x.taskId === task),
        b,
      );
      return b;
    };
    const missing = await run(
      change((c, b) => {
        b.cases = b.cases.filter((x) => x !== c);
      }),
    );
    assert.equal(resultFor(missing, task).reason, 'EVIDENCE_MISSING');
    const tamper = await run(
      change((c) => {
        c.observations[0].payload.measurement.principalCount = 2;
      }),
    );
    assert.equal(resultFor(tamper, task).reason, 'SIGNATURE_REJECTED');
    const mock = await run(
      change((c) => {
        const p = { ...c.observations[0].payload, mode: 'mock' };
        c.observations[0] = signed(p, keys[task].sourceKeys[p.source]);
      }),
    );
    assert.equal(resultFor(mock, task).reason, 'INVALID_OBSERVATION');
    const scopeMismatch = await run(
      change((c) => {
        const p = { ...c.observations[0].payload, scope: { ...scope, tenant: 'other' } };
        c.observations[0] = signed(p, keys[task].sourceKeys[p.source]);
      }),
    );
    assert.equal(resultFor(scopeMismatch, task).reason, 'SCOPE_MISMATCH');
    const stale = await run(
      change((c) => {
        const p = {
          ...c.observations[0].payload,
          observedAt: new Date(now - 3600001).toISOString(),
        };
        c.observations[0] = signed(p, keys[task].sourceKeys[p.source]);
      }),
    );
    assert.equal(resultFor(stale, task).reason, 'STALE_OBSERVATION');
    const mismatchedReview = await run(
      change((c) => {
        const p = {
          ...c.observations[0].payload,
          measurement: { ...c.observations[0].payload.measurement, principalCount: 2 },
        };
        c.observations[0] = signed(p, keys[task].sourceKeys[p.source]);
      }),
    );
    assert.equal(resultFor(mismatchedReview, task).reason, 'REVIEW_MISMATCH');
    const changedPolicy = structuredClone(config);
    changedPolicy.tasks['IDP-10-054'].expected.maxP95Ms += 1;
    assert.equal(
      resultFor(await verifyBatch(changedPolicy, bundle, root, { now }), 'IDP-10-054').reason,
      'REVIEW_REJECTED',
    );
    const untrusted = structuredClone(config);
    untrusted.tasks[task].reviewer = untrusted.tasks[task].sources.identity;
    assert.equal(
      resultFor(await verifyBatch(untrusted, bundle, root, { now }), task).reason,
      'NONINDEPENDENT_KEYS',
    );
    await assert.rejects(
      run({ ...bundle, cases: [bundle.cases[0], bundle.cases[0]] }),
      /DUPLICATE/,
    );
  }));
test('actual evidence bytes must exist and match, and symlinks are rejected', () =>
  fixture(async ({ root, config, bundle }) => {
    const id = 'IDP-02-049',
      target = bundle.cases.find((x) => x.taskId === id),
      d = target.observations[0].payload.artifactSha256;
    const path = join(root, d.slice(7) + '.evidence');
    assert.equal((await localArtifact(path)).digest, d);
    await writeFile(path, 'modified');
    assert.equal(
      resultFor(await verifyBatch(config, bundle, root, { now }), id).reason,
      'ARTIFACT_HASH_MISMATCH',
    );
    await rm(path);
    await symlink(
      join(root, target.observations[1].payload.artifactSha256.slice(7) + '.evidence'),
      path,
    );
    await assert.rejects(artifactDigest(root, d));
  }));
test('latency, error and unresolved security thresholds reject bad measurements', () =>
  fixture(async ({ config, bundle }) => {
    const id = 'IDP-10-054',
      p = bundle.cases.find((x) => x.taskId === id).observations[0].payload,
      policy = config.tasks[id];
    for (const [key, value] of [
      ['p95Ms', policy.expected.maxP95Ms + 1],
      ['errorBps', policy.expected.maxErrorBps + 1],
      ['requests', policy.expected.minRequests - 1],
    ]) {
      assert.throws(
        () =>
          validateObservation(
            id,
            p.source,
            { ...p, measurement: { ...p.measurement, [key]: value } },
            policy.scope,
            policy.expected,
            now,
            3600000,
          ),
        /MEASUREMENT_REJECTED/,
      );
    }
  }));
test('authenticated GitHub probe pins repo, commit and digest, rejects a fork or expired artifact', async () => {
  const repository = scope.repository,
    commit = scope.commit,
    artifactId = '42',
    digest = 'sha256:' + 'e'.repeat(64),
    token = 'x'.repeat(32);
  const input = { repository, commit, artifactId, digest, token };
  let fork = false,
    expired = false;
  const send = async (url, opts) => {
    assert.equal(opts.method, 'GET');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers.authorization, 'Bearer ' + token);
    if (url.endsWith('/commits/' + commit)) return Response.json({ sha: commit });
    if (url.endsWith('/actions/artifacts/42'))
      return Response.json({
        id: 42,
        digest,
        expired,
        workflow_run: { head_sha: commit, repository_id: 1, head_repository_id: fork ? 2 : 1 },
      });
    return Response.json({ id: 1, full_name: repository });
  };
  assert.deepEqual(await githubArtifact(input, send), { repository, commit, digest, artifactId });
  fork = true;
  await assert.rejects(githubArtifact(input, send));
  fork = false;
  expired = true;
  await assert.rejects(githubArtifact(input, send));
});
