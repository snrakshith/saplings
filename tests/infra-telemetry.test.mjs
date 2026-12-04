import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createTelemetryStackPlan, createDevSecOpsPlan } from '../packages/infra/dist/index.js';
import { checkWorkflowSource } from '../scripts/workflow-policy.mjs';
import { loadBundledAssets } from '../packages/infra/dist/assets.js';

const config = {
  namespace: 'monitoring',
  applicationNamespaces: ['application'],
  storageClass: 'encrypted-gp3',
  grafanaAdminSecret: 'grafana-admin',
  alertmanagerConfigSecret: 'alertmanager-routing',
  region: 'ap-south-1',
  lokiChunksBucket: 'example-loki-chunks',
  lokiRulerBucket: 'example-loki-ruler',
  lokiAdminBucket: 'example-loki-admin',
  tempoBucket: 'example-tempo-traces',
  collectorImage: 'example.invalid/otelcol@sha256:' + 'a'.repeat(64),
  charts: Object.fromEntries(
    ['metrics', 'logs', 'traces', 'collector'].map((name) => [name, 'b'.repeat(64)]),
  ),
  endpoints: {
    prometheus: 'http://prometheus.monitoring.svc.cluster.local:9090',
    loki: 'http://loki.monitoring.svc.cluster.local:80',
    tempoQuery: 'http://tempo-query.monitoring.svc.cluster.local:3200',
    tempoOtlp: 'http://tempo-distributor.monitoring.svc.cluster.local:4318',
  },
};

test('telemetry stack uses private services, secret references and reviewed chart hashes', () => {
  const plan = createTelemetryStackPlan(config);
  assert.equal(plan.files.length, 6);
  const values = (name) => JSON.parse(plan.files.find((file) => file.path.endsWith(name)).content);
  assert.equal(
    values('metrics.values.json').alertmanager.alertmanagerSpec.configSecret,
    'alertmanager-routing',
  );
  assert.equal(values('logs.values.json').loki.storage.type, 's3');
  assert.equal(
    values('collector.values.json').config.service.pipelines.logs.exporters[0],
    'otlphttp/logs',
  );
  assert.equal(values('network-policy.json').items[1].spec.ingress[0].ports[0].port, 4318);
  assert.throws(() => createTelemetryStackPlan({ ...config, namespace: 'default' }));
  assert.throws(() => createTelemetryStackPlan({ ...config, charts: {} }));
  assert.throws(() =>
    createTelemetryStackPlan({ ...config, tempoBucket: config.lokiChunksBucket }),
  );
  assert.throws(() =>
    createTelemetryStackPlan({
      ...config,
      endpoints: { ...config.endpoints, loki: 'http://example.com:80' },
    }),
  );
  assert.ok(
    loadBundledAssets('telemetry').some((file) => file.path.endsWith('render-telemetry.sh')),
  );
});

test('DevSecOps profiles are pinned, fail closed and restrict DAST to a disposable local target', () => {
  const source = createDevSecOpsPlan('source').files[0].content;
  const container = createDevSecOpsPlan('container').files[0].content;
  for (const content of [source, container]) {
    assert.deepEqual(checkWorkflowSource(content, 'generated.yml'), []);
    assert.match(content, /github\/codeql-action/);
    assert.match(content, /gitleaks\/gitleaks-action/);
    assert.match(content, /scan-type: config/);
    assert.match(content, /scan-type: fs/);
    assert.doesNotMatch(content, /pull_request_target|id-token: write|continue-on-error/);
  }
  assert.match(container, /scan-type: image/);
  assert.match(container, /cyclonedx/);
  assert.match(container, /127\.0\.0\.1:18080/);
  assert.match(container, /SAPLINGS_ZAP_IMAGE/);
  assert.doesNotMatch(source, /zap-baseline/);
  assert.throws(() => createDevSecOpsPlan('production'));
});
