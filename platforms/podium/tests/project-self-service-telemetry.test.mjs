import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { createLogger, createObservability } from '@saplings/observability';

test('loopback OTLP traces and metrics, correlated failure log, alert transitions and redaction', async () => {
  const received = [],
    logs = [];
  const receiver = createServer(async (req, res) => {
    try {
      assert.ok(['/v1/traces', '/v1/metrics'].includes(req.url));
      assert.match(req.headers['content-type'], /application\/json/);
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 4 * 1024 * 1024) throw Error('oversize');
        chunks.push(chunk);
      }
      received.push({ path: req.url, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
    } catch {
      res.writeHead(400);
      res.end();
    }
  }).listen(0, '127.0.0.1');
  await once(receiver, 'listening');
  // Scope transport to the local receiver, overriding any inherited exporter destinations.
  const settings = {
    OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:' + receiver.address().port,
    OTEL_EXPORTER_OTLP_TRACES_ENDPOINT:
      'http://127.0.0.1:' + receiver.address().port + '/v1/traces',
    OTEL_EXPORTER_OTLP_METRICS_ENDPOINT:
      'http://127.0.0.1:' + receiver.address().port + '/v1/metrics',
    OTEL_EXPORTER_OTLP_PROTOCOL: 'http/json',
    OTEL_EXPORTER_OTLP_TRACES_PROTOCOL: 'http/json',
    OTEL_EXPORTER_OTLP_METRICS_PROTOCOL: 'http/json',
    OTEL_EXPORTER_OTLP_HEADERS: '',
    OTEL_EXPORTER_OTLP_TRACES_HEADERS: '',
    OTEL_EXPORTER_OTLP_METRICS_HEADERS: '',
    OTEL_EXPORTER_OTLP_COMPRESSION: 'none',
    OTEL_EXPORTER_OTLP_TRACES_COMPRESSION: 'none',
    OTEL_EXPORTER_OTLP_METRICS_COMPRESSION: 'none',
    OTEL_TRACES_EXPORTER: 'otlp',
    OTEL_METRICS_EXPORTER: 'otlp',
    OTEL_LOGS_EXPORTER: 'none',
    OTEL_TRACES_SAMPLER: 'always_on',
    OTEL_SDK_DISABLED: 'false',
    OTEL_RESOURCE_ATTRIBUTES: '',
    OTEL_SERVICE_NAME: 'provisioning-acceptance',
    OTEL_METRIC_EXPORT_INTERVAL: '100',
    OTEL_BSP_SCHEDULE_DELAY: '100',
  };
  const previous = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
  Object.assign(process.env, settings);
  let sdk, db, unregister;
  try {
    sdk = new NodeSDK();
    sdk.start();
    const { traceScmProvider, registerProvisioningMetrics, provisioningAlertMonitor } =
      await import('../dist/server/telemetry.js');
    const { LiveProvisioning } = await import('../dist/server/projects/provisioning/live.js');
    const { sqliteMockScm } = await import('../dist/server/projects/provisioning/mock-scm.js');
    const { planDigest } = await import('../dist/server/projects/provisioning/preview.js');
    db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL)');
    let time = 1000;
    const live = new LiveProvisioning(db, () => time),
      mock = new LiveProvisioning(db, () => time, 'mock');
    const secret = 'fixture-secret-never-export',
      input = {
        id: 'private-project',
        name: 'Private',
        category: 'mobile-saas',
        foundation: 'local',
        owner: 'example-org',
        repository: 'private-project',
        visibility: 'private',
      };
    const files = [{ path: 'README.md', content: secret }],
      snapshotDigest = 'a'.repeat(64);
    const preview = {
      id: randomUUID(),
      input,
      snapshotDigest,
      sourceCommit: null,
      digest: planDigest(input, snapshotDigest, null, files),
      manifest: [],
      expiresAt: 999999,
    };
    let op = mock.submit('private-actor', randomUUID(), preview, files, ['example-org'], {});
    const log = createLogger({
      serviceName: 'provisioning-acceptance',
      write: (line) => {
        logs.push(JSON.parse(line));
      },
    });
    const base = sqliteMockScm(db);
    const provider = traceScmProvider(
      {
        ...base,
        govern: async () => {
          throw Error(secret);
        },
      },
      'mock',
      log,
    );
    unregister = registerProvisioningMetrics(live, mock);
    const monitor = provisioningAlertMonitor(live, mock, log);
    time += 301000;
    await monitor.check();
    await monitor.check();
    assert.equal(
      logs.filter((l) => l.fields?.kind === 'queue_stale' && l.fields.status === 'firing').length,
      1,
    );
    await createObservability({ serviceName: 'provisioning-acceptance' }).withSpan(
      'acceptance.parent',
      async () => {
        for (let i = 0; i < 4; i++)
          op = await mock.advance('private-actor', op.id, provider, ['example-org'], {});
      },
    );
    assert.equal(op.state, 'reconciliation_required');
    await monitor.check();
    await monitor.check();
    assert.equal(
      logs.filter((l) => l.fields?.kind === 'queue_stale' && l.fields.status === 'resolved').length,
      1,
    );
    assert.equal(
      logs.filter(
        (l) => l.fields?.kind === 'reconciliation_required' && l.fields.status === 'firing',
      ).length,
      1,
    );
    assert.equal(
      logs.filter((l) => l.fields?.kind === 'governance_uncertain' && l.fields.status === 'firing')
        .length,
      1,
    );
    // Test delivery on transient source failure without falsely resolving the previously firing alert.
    let unavailable = false;
    const transient = provisioningAlertMonitor(
      live,
      {
        metricSnapshot() {
          if (unavailable) throw Error(secret);
          return mock.metricSnapshot();
        },
      },
      log,
    );
    await transient.check();
    unavailable = true;
    await transient.check();
    await transient.check();
    unavailable = false;
    await transient.check();
    assert.equal(
      logs.filter((l) => l.fields?.kind === 'storage_unavailable' && l.fields.status === 'firing')
        .length,
      1,
    );
    assert.equal(
      logs.filter((l) => l.fields?.kind === 'storage_unavailable' && l.fields.status === 'resolved')
        .length,
      1,
    );
    const spans = () =>
      received
        .filter((r) => r.path === '/v1/traces')
        .flatMap((r) => r.body.resourceSpans ?? [])
        .flatMap((r) => r.scopeSpans ?? [])
        .flatMap((r) => r.spans ?? []);
    const metrics = () =>
      received
        .filter((r) => r.path === '/v1/metrics')
        .flatMap((r) => r.body.resourceMetrics ?? [])
        .flatMap((r) => r.scopeMetrics ?? [])
        .flatMap((r) => r.metrics ?? []);
    const deadline = Date.now() + 10000;
    while (
      Date.now() < deadline &&
      (!spans().some((s) => s.name === 'console.project-provisioning.govern') ||
        !metrics().some((m) => m.name === 'console.provisioning.alert.active'))
    )
      await delay(50);
    const failed = spans().find((s) => s.name === 'console.project-provisioning.govern'),
      parent = spans().find((s) => s.name === 'acceptance.parent');
    assert.ok(failed && parent);
    assert.equal(failed.parentSpanId, parent.spanId);
    assert.equal(failed.traceId, parent.traceId);
    assert.equal(failed.status.code, 2);
    const failure = logs.find((l) => l.event === 'console.provisioning.provider.failed');
    assert.equal(failure.trace_id, failed.traceId);
    assert.equal(failure.span_id, failed.spanId);
    const metricsByName = (name) => metrics().filter((m) => m.name === name);
    for (const name of [
      'console.provisioning.operations',
      'console.provisioning.queue.oldest_age',
      'console.provisioning.retained_attempts',
      'console.provisioning.provider.calls',
      'console.provisioning.provider.duration',
      'console.provisioning.alert.active',
    ])
      assert.ok(metricsByName(name).length, name);
    const active = metricsByName('console.provisioning.alert.active').flatMap(
      (m) => m.gauge?.dataPoints ?? [],
    );
    assert.ok(
      active.some(
        (p) =>
          p.attributes?.some(
            (a) => a.key === 'kind' && a.value?.stringValue === 'reconciliation_required',
          ) &&
          p.attributes?.some((a) => a.key === 'mode' && a.value?.stringValue === 'mock') &&
          Number(p.asDouble ?? p.asInt) === 1,
      ),
    );
    // Resolve through safe mock recovery, and verify bounded alert delivery.
    mock.recoverMock('private-actor', op.id);
    await monitor.check();
    assert.equal(
      logs.filter(
        (l) => l.fields?.kind === 'reconciliation_required' && l.fields.status === 'resolved',
      ).length,
      1,
    );
    await sdk.shutdown();
    sdk = undefined;
    const output = JSON.stringify({ received, logs });
    for (const forbidden of [secret, 'private-project', 'private-actor', input.owner])
      assert.ok(!output.includes(forbidden), forbidden);
  } finally {
    unregister?.();
    await sdk?.shutdown();
    db?.close();
    for (const [key, value] of Object.entries(previous))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    receiver.closeAllConnections();
    await new Promise((resolve) => receiver.close(resolve));
  }
});
