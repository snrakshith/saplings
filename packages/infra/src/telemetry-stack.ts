import type { InfrastructurePlan } from './workload.js';

export interface TelemetryStackInput {
  namespace: string;
  applicationNamespaces: string[];
  storageClass: string;
  grafanaAdminSecret: string;
  alertmanagerConfigSecret: string;
  region: string;
  lokiChunksBucket: string;
  lokiRulerBucket: string;
  lokiAdminBucket: string;
  tempoBucket: string;
  collectorImage: string;
  charts: Record<'metrics' | 'logs' | 'traces' | 'collector', string>;
  endpoints: {
    prometheus: string;
    loki: string;
    tempoQuery: string;
    tempoOtlp: string;
  };
}

const dns = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const digest = /^[a-f0-9]{64}$/;
const names = ['metrics', 'logs', 'traces', 'collector'] as const;

function serviceUrl(value: string, namespace: string) {
  if (typeof value !== 'string') throw Error('Invalid telemetry service URL');
  const url = new URL(value);
  if (
    url.protocol !== 'http:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    !/^http:\/\/[a-z0-9.-]+:[0-9]{1,5}\/?$/.test(value) ||
    !url.hostname.endsWith('.' + namespace + '.svc.cluster.local') ||
    !dns.test(url.hostname.split('.')[0])
  )
    throw Error('Use a private, namespace-local Kubernetes service URL with an explicit port');
  return url.origin;
}

/** Pure values generation for independently reviewed upstream chart archives. */
export function createTelemetryStackPlan(input: TelemetryStackInput): InfrastructurePlan {
  if (!input || typeof input !== 'object') throw Error('Invalid telemetry configuration');
  const {
    namespace,
    applicationNamespaces,
    storageClass,
    grafanaAdminSecret,
    alertmanagerConfigSecret,
    region,
    lokiChunksBucket,
    lokiRulerBucket,
    lokiAdminBucket,
    tempoBucket,
    collectorImage,
    charts,
    endpoints,
  } = input;
  const buckets = [lokiChunksBucket, lokiRulerBucket, lokiAdminBucket, tempoBucket];
  if (
    [namespace, storageClass, grafanaAdminSecret, alertmanagerConfigSecret].some(
      (value) => typeof value !== 'string' || !dns.test(value),
    ) ||
    ['default', 'kube-system', 'kube-public', 'kube-node-lease'].includes(namespace) ||
    !Array.isArray(applicationNamespaces) ||
    !applicationNamespaces.length ||
    applicationNamespaces.length > 100 ||
    applicationNamespaces.some(
      (value) => typeof value !== 'string' || !dns.test(value) || value === namespace,
    ) ||
    new Set(applicationNamespaces).size !== applicationNamespaces.length ||
    typeof region !== 'string' ||
    !/^[a-z]{2}(?:-[a-z]+)+-[0-9]$/.test(region) ||
    buckets.some(
      (bucket) =>
        typeof bucket !== 'string' ||
        bucket.length < 3 ||
        !dns.test(bucket) ||
        ['chunks', 'ruler', 'admin'].includes(bucket),
    ) ||
    new Set(buckets).size !== buckets.length ||
    typeof collectorImage !== 'string' ||
    !/^[a-z0-9][a-z0-9._:/-]*@sha256:[a-f0-9]{64}$/.test(collectorImage) ||
    !charts ||
    names.some((name) => typeof charts[name] !== 'string' || !digest.test(charts[name])) ||
    !endpoints
  )
    throw Error('Invalid telemetry configuration');
  const prometheus = serviceUrl(endpoints.prometheus, namespace);
  const loki = serviceUrl(endpoints.loki, namespace);
  const tempoQuery = serviceUrl(endpoints.tempoQuery, namespace);
  const tempoOtlp = serviceUrl(endpoints.tempoOtlp, namespace);
  const storage = (size: string) => ({
    storageClassName: storageClass,
    accessModes: ['ReadWriteOnce'],
    resources: { requests: { storage: size } },
  });
  const namespaceSelector = {
    matchExpressions: [
      { key: 'kubernetes.io/metadata.name', operator: 'In', values: applicationNamespaces },
    ],
  };
  const monitoringNamespaceSelector = {
    matchExpressions: [
      {
        key: 'kubernetes.io/metadata.name',
        operator: 'In',
        values: [namespace, ...applicationNamespaces],
      },
    ],
  };
  const metrics = {
    grafana: {
      admin: {
        existingSecret: grafanaAdminSecret,
        userKey: 'admin-user',
        passwordKey: 'admin-password',
      },
      service: { type: 'ClusterIP' },
      ingress: { enabled: false },
      persistence: { enabled: true, storageClassName: storageClass, size: '10Gi' },
      'grafana.ini': { 'auth.anonymous': { enabled: false }, users: { allow_sign_up: false } },
      additionalDataSources: [
        { name: 'Loki', type: 'loki', uid: 'saplings-loki', url: loki, access: 'proxy' },
        { name: 'Tempo', type: 'tempo', uid: 'saplings-tempo', url: tempoQuery, access: 'proxy' },
      ],
    },
    prometheus: {
      service: { type: 'ClusterIP' },
      prometheusSpec: {
        replicas: 2,
        retention: '30d',
        retentionSize: '40GB',
        enableRemoteWriteReceiver: true,
        serviceMonitorSelectorNilUsesHelmValues: false,
        serviceMonitorSelector: {},
        serviceMonitorNamespaceSelector: monitoringNamespaceSelector,
        ruleSelectorNilUsesHelmValues: false,
        ruleSelector: {},
        ruleNamespaceSelector: monitoringNamespaceSelector,
        storageSpec: { volumeClaimTemplate: { spec: storage('50Gi') } },
        resources: {
          requests: { cpu: '500m', memory: '2Gi' },
          limits: { cpu: '2', memory: '4Gi' },
        },
      },
    },
    alertmanager: {
      service: { type: 'ClusterIP' },
      alertmanagerSpec: {
        replicas: 3,
        retention: '120h',
        useExistingSecret: true,
        configSecret: alertmanagerConfigSecret,
        storage: { volumeClaimTemplate: { spec: storage('5Gi') } },
      },
    },
  };
  const logs = {
    deploymentMode: 'Monolithic',
    loki: {
      auth_enabled: true,
      commonConfig: { replication_factor: 3 },
      schemaConfig: {
        configs: [
          {
            from: '2024-04-01',
            store: 'tsdb',
            object_store: 's3',
            schema: 'v13',
            index: { prefix: 'index_', period: '24h' },
          },
        ],
      },
      storage: {
        type: 's3',
        bucketNames: { chunks: lokiChunksBucket, ruler: lokiRulerBucket, admin: lokiAdminBucket },
        s3: { region },
      },
      limits_config: { retention_period: '720h', allow_structured_metadata: true },
      compactor: { retention_enabled: true, delete_request_store: 's3' },
    },
    serviceAccount: { create: false, name: 'saplings-loki' },
    singleBinary: {
      replicas: 3,
      persistence: { enabled: true, storageClass, size: '20Gi' },
      resources: {
        requests: { cpu: '500m', memory: '1Gi' },
        limits: { cpu: '2', memory: '4Gi' },
      },
    },
    gateway: { enabled: true, service: { type: 'ClusterIP' }, ingress: { enabled: false } },
    read: { replicas: 0 },
    write: { replicas: 0 },
    backend: { replicas: 0 },
    ingester: { replicas: 0 },
    querier: { replicas: 0 },
    queryFrontend: { replicas: 0 },
    queryScheduler: { replicas: 0 },
    distributor: { replicas: 0 },
    compactor: { replicas: 0 },
    indexGateway: { replicas: 0 },
    bloomPlanner: { replicas: 0 },
    bloomBuilder: { replicas: 0 },
    bloomGateway: { replicas: 0 },
    minio: { enabled: false },
    lokiCanary: { enabled: false },
    test: { enabled: false },
  };
  const traces = {
    serviceAccount: { create: false, name: 'saplings-tempo' },
    multitenancyEnabled: true,
    storage: { trace: { backend: 's3', s3: { bucket: tempoBucket, region } } },
    traces: { otlp: { grpc: { enabled: false }, http: { enabled: true } } },
    distributor: { replicas: 2 },
    ingester: {
      replicas: 3,
      persistence: { enabled: true, storageClass, size: '20Gi' },
    },
    querier: { replicas: 2 },
    queryFrontend: { replicas: 2 },
    compactor: { config: { compaction: { block_retention: '720h' } } },
    minio: { enabled: false },
  };
  const imageParts = collectorImage.split('@sha256:');
  const collector = {
    mode: 'deployment',
    replicaCount: 2,
    image: { repository: imageParts[0], digest: 'sha256:' + imageParts[1] },
    command: { name: 'otelcol-contrib' },
    service: { type: 'ClusterIP' },
    podLabels: { 'saplings.io/telemetry-role': 'collector' },
    ports: {
      otlp: { enabled: false },
      'otlp-http': { enabled: true },
      jaeger: { enabled: false },
      'jaeger-thrift': { enabled: false },
      zipkin: { enabled: false },
    },
    resources: {
      requests: { cpu: '200m', memory: '256Mi' },
      limits: { cpu: '1', memory: '1Gi' },
    },
    config: {
      receivers: {
        jaeger: null,
        zipkin: null,
        prometheus: null,
        otlp: { protocols: { grpc: null, http: { endpoint: '0.0.0.0:4318' } } },
      },
      processors: {
        memory_limiter: { check_interval: '1s', limit_percentage: 75, spike_limit_percentage: 15 },
        batch: {},
        'attributes/redact': {
          actions: [
            'authorization',
            'http.request.header.authorization',
            'http.request.header.cookie',
            'db.statement',
          ].map((key) => ({ key, action: 'delete' })),
        },
      },
      exporters: {
        debug: null,
        prometheusremotewrite: { endpoint: prometheus + '/api/v1/write' },
        'otlphttp/logs': { endpoint: loki + '/otlp', headers: { 'X-Scope-OrgID': 'saplings' } },
        'otlphttp/traces': { endpoint: tempoOtlp, headers: { 'X-Scope-OrgID': 'saplings' } },
      },
      service: {
        pipelines: {
          metrics: {
            receivers: ['otlp'],
            processors: ['memory_limiter', 'batch'],
            exporters: ['prometheusremotewrite'],
          },
          logs: {
            receivers: ['otlp'],
            processors: ['memory_limiter', 'attributes/redact', 'batch'],
            exporters: ['otlphttp/logs'],
          },
          traces: {
            receivers: ['otlp'],
            processors: ['memory_limiter', 'attributes/redact', 'batch'],
            exporters: ['otlphttp/traces'],
          },
        },
      },
    },
  };
  const internalPolicy = {
    apiVersion: 'networking.k8s.io/v1',
    kind: 'NetworkPolicy',
    metadata: { name: 'saplings-telemetry-ingress', namespace },
    spec: {
      podSelector: {},
      policyTypes: ['Ingress'],
      ingress: [{ from: [{ podSelector: {} }] }],
    },
  };
  const collectorPolicy = {
    apiVersion: 'networking.k8s.io/v1',
    kind: 'NetworkPolicy',
    metadata: { name: 'saplings-telemetry-collector', namespace },
    spec: {
      podSelector: { matchLabels: { 'saplings.io/telemetry-role': 'collector' } },
      policyTypes: ['Ingress'],
      ingress: [{ from: [{ namespaceSelector }], ports: [{ protocol: 'TCP', port: 4318 }] }],
    },
  };
  const policy = { apiVersion: 'v1', kind: 'List', items: [internalPolicy, collectorPolicy] };
  // Datasource requests need the same fixed tenant as the trusted collector.
  for (const source of metrics.grafana.additionalDataSources) {
    Object.assign(source, {
      jsonData: { httpHeaderName1: 'X-Scope-OrgID' },
      secureJsonData: { httpHeaderValue1: 'saplings' },
    });
  }
  const values = { metrics, logs, traces, collector };
  const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
  return {
    files: [
      ...names.map((name) => ({
        path: 'infra/telemetry/' + name + '.values.json',
        content: json(values[name]),
      })),
      {
        path: 'infra/telemetry/chart-lock.json',
        content: json({
          namespace,
          charts: Object.fromEntries(names.map((name) => [name, charts[name]])),
        }),
      },
      { path: 'infra/telemetry/network-policy.json', content: json(policy) },
    ],
    commands: [],
    notes: [
      'Render reviewed chart archives against their recorded SHA256 before deployment.',
      'Use a dedicated private monitoring namespace and trusted app namespaces; this is one telemetry trust domain, not SaaS tenant isolation.',
      'Pre-create Grafana and Alertmanager secrets, storage class, dedicated encrypted S3 buckets, Loki and Tempo workload identities.',
      'Verify service names, chart values, TLS/mTLS boundaries, collector image compatibility, alert delivery, retention and failover in staging.',
      'The ingress policy allows telemetry from approved namespaces only; verify CNI support and additional monitoring/scrape paths.',
    ],
  };
}
