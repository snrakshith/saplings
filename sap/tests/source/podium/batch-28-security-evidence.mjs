import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { SecurityEvidence, projectScanner } from '../dist/server/security-evidence.js';

const admin = { id: 'admin', role: 'admin', projects: [] };
const operator = {
  id: 'operator',
  role: 'operator',
  projects: ['p'],
  environments: ['development'],
};
const viewer = { id: 'viewer', role: 'viewer', projects: ['p'], environments: ['development'] };
const commit = 'a'.repeat(40);
const secret = 'synthetic-sensitive-marker';
const env = 'development';
test('six scanner formats project only selected fields', () => {
  assert.deepEqual(projectScanner('secret', [{ Secret: secret, RuleID: secret, File: secret }]), [
    { kind: 'secret', severity: 'high', rule: 'secret-detected' },
  ]);
  assert.deepEqual(
    projectScanner('sast', {
      runs: [{ results: [{ ruleId: 'rule-1', level: 'error', message: { text: secret } }] }],
    })[0],
    { kind: 'sast', severity: 'high', rule: 'rule-1' },
  );
  assert.equal(
    projectScanner('sast', {
      results: [{ check_id: 'rule-2', extra: { severity: 'WARNING', message: secret } }],
    })[0].severity,
    'medium',
  );
  const trivy = {
    Metadata: { ImageID: 'sha256:' + 'b'.repeat(64) },
    Results: [
      {
        Vulnerabilities: [
          {
            VulnerabilityID: 'CVE-2026-1234',
            Severity: 'CRITICAL',
            PkgName: 'test',
            InstalledVersion: '1.0',
            FixedVersion: '2.0',
            Description: secret,
          },
        ],
      },
    ],
  };
  assert.equal(projectScanner('dependency', trivy)[0].remediation, '2.0');
  assert.equal(projectScanner('container', trivy)[0].imageDigest, trivy.Metadata.ImageID);
  assert.equal(
    projectScanner('iac', {
      results: {
        failed_checks: [{ check_id: 'CKV_1', resource: 'aws_s3_bucket.example', severity: 'HIGH' }],
      },
    })[0].resource,
    'aws_s3_bucket.example',
  );
  const dast = projectScanner('dast', {
    site: [
      {
        alerts: [
          {
            riskcode: '3',
            pluginid: '1001',
            instances: [{ uri: 'https://example.test/' + secret }],
          },
        ],
      },
    ],
  });
  assert.ok(!JSON.stringify(dast).includes(secret));
  assert.throws(() =>
    projectScanner(
      'secret',
      Array.from({ length: 501 }, () => ({})),
    ),
  );
});
test('durable remediation, scope fencing, independent expiry and proof separate from status', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(
    "CREATE TABLE developer_teams(project_id TEXT,id TEXT); INSERT INTO developer_teams VALUES('p','security');",
  );
  let now = 1000000;
  const service = new SecurityEvidence(db, () => now);
  const importScan = (sha, artifact) =>
    service.ingest(operator, 'p', env, {
      kind: 'secret',
      commit: sha,
      artifact: JSON.stringify(artifact),
    });
  importScan(commit, [{ Secret: secret }]);
  assert.throws(() => service.list(operator, 'q', env, undefined));
  assert.throws(() => service.list(operator, 'p', 'production', undefined));
  assert.throws(() => service.ingest(viewer, 'p', env, { kind: 'secret', commit, artifact: '[]' }));
  let f = service.list(viewer, 'p', env, undefined).items[0];
  assert.ok(
    !JSON.stringify(db.prepare('SELECT * FROM security_finding_inventory').all()).includes(secret),
  );
  const change = (actor, action, params) => {
    f = service.change(actor, 'p', env, action, { id: f.id, revision: f.revision, ...params });
  };
  assert.throws(() => change(operator, 'assign', { owner: 'other', dueAt: now + 1000 }));
  change(operator, 'assign', { owner: 'security', dueAt: now + 1000 });
  assert.throws(() =>
    service.change(operator, 'p', env, 'transition', {
      id: f.id,
      revision: 1,
      status: 'in-progress',
    }),
  );
  change(operator, 'transition', { status: 'in-progress' });
  change(operator, 'transition', { status: 'resolved' });
  assert.equal(f.proof, null);
  now++;
  const later = importScan('b'.repeat(40), []);
  change(operator, 'proof', { scanId: later.scanId });
  assert.equal(f.proof.verified, false);
  change(operator, 'request-exception', {
    reason: 'Temporary accepted risk',
    expiresAt: now + 100,
  });
  assert.throws(() => change(operator, 'approve-exception', {}));
  change(admin, 'approve-exception', {});
  assert.equal(
    service.list(viewer, 'p', env, undefined).items.find((x) => x.id === f.id).exceptionActive,
    true,
  );
  now += 101;
  assert.equal(
    service.list(viewer, 'p', env, undefined).items.find((x) => x.id === f.id).exceptionActive,
    false,
  );
  db.close();
});
