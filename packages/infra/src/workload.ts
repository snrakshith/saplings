export interface InfrastructureFile {
  path: string;
  content: string;
}

export interface InfrastructurePlan {
  files: InfrastructureFile[];
  commands: string[];
  notes: string[];
}

export interface WorkloadInput {
  name: string;
  namespace: string;
  environment: 'development' | 'staging' | 'production';
  image: string;
  port: number;
  healthPath: string;
  replicas?: number;
  existingSecret?: string;
  restrictIngress?: boolean;
  infisicalReload?: boolean;
}

const dns = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const reserved = new Set(['default', 'kube-system', 'kube-public', 'kube-node-lease']);
const imageDigest = /^[a-z0-9][a-z0-9._:/-]*@sha256:[a-f0-9]{64}$/;
const keys = new Set([
  'name',
  'namespace',
  'environment',
  'image',
  'port',
  'healthPath',
  'replicas',
  'existingSecret',
  'restrictIngress',
  'infisicalReload',
]);

export function validateWorkload(input: unknown): WorkloadInput & { replicas: number } {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw Error('Expected workload object');
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some((key) => !keys.has(key))) throw Error('Unknown workload field');
  const {
    name,
    namespace,
    environment,
    image,
    port,
    healthPath,
    existingSecret,
    restrictIngress,
    infisicalReload,
  } = value;
  const replicas =
    value.replicas === undefined ? (environment === 'production' ? 2 : 1) : value.replicas;
  if (typeof name !== 'string' || !dns.test(name)) throw Error('Invalid workload name');
  if (typeof namespace !== 'string' || !dns.test(namespace) || reserved.has(namespace))
    throw Error('Dedicated namespace required');
  if (environment !== 'development' && environment !== 'staging' && environment !== 'production')
    throw Error('Invalid environment');
  if (typeof image !== 'string' || image.length > 512 || !imageDigest.test(image))
    throw Error('Immutable image digest required');
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error('Invalid non-privileged port');
  if (
    typeof healthPath !== 'string' ||
    healthPath.length > 128 ||
    !/^\/[a-zA-Z0-9/_-]*$/.test(healthPath)
  )
    throw Error('Invalid health path');
  if (typeof replicas !== 'number' || !Number.isInteger(replicas) || replicas < 1 || replicas > 20)
    throw Error('Invalid replica count');
  if (environment === 'production' && replicas < 2) throw Error('Production requires two replicas');
  if (
    existingSecret !== undefined &&
    (typeof existingSecret !== 'string' || !dns.test(existingSecret))
  )
    throw Error('Invalid existing secret name');
  if (restrictIngress !== undefined && typeof restrictIngress !== 'boolean')
    throw Error('Invalid ingress policy flag');
  if (
    infisicalReload !== undefined &&
    (typeof infisicalReload !== 'boolean' || (infisicalReload && !existingSecret))
  )
    throw Error('Infisical reload requires a managed Secret reference');
  return {
    name,
    namespace,
    environment,
    image,
    port,
    healthPath,
    replicas,
    existingSecret,
    restrictIngress,
    infisicalReload,
  };
}

/** Pure, deterministic render. No filesystem, cluster credentials or execution. */
export function createWorkloadPlan(input: unknown): InfrastructurePlan {
  const config = validateWorkload(input);
  const { name, namespace, environment, image, port, healthPath, replicas, existingSecret } =
    config;
  const labels = { 'app.kubernetes.io/name': name, 'saplings.io/environment': environment };
  const metadata = { name, namespace, labels };
  const probe = { httpGet: { path: healthPath, port }, periodSeconds: 10, timeoutSeconds: 3 };
  const objects: object[] = [
    {
      apiVersion: 'apps/v1',
      kind: 'Deployment',
      metadata: {
        ...metadata,
        ...(config.infisicalReload && {
          annotations: { 'secrets.infisical.com/auto-reload': 'true' },
        }),
      },
      spec: {
        replicas,
        selector: { matchLabels: labels },
        strategy: { type: 'RollingUpdate', rollingUpdate: { maxUnavailable: 0, maxSurge: 1 } },
        template: {
          metadata: { labels },
          spec: {
            automountServiceAccountToken: false,
            securityContext: { runAsNonRoot: true, seccompProfile: { type: 'RuntimeDefault' } },
            containers: [
              {
                name,
                image,
                ports: [{ name: 'http', containerPort: port }],
                securityContext: {
                  allowPrivilegeEscalation: false,
                  readOnlyRootFilesystem: true,
                  capabilities: { drop: ['ALL'] },
                },
                resources: {
                  requests: { cpu: '100m', memory: '128Mi' },
                  limits: { cpu: '1', memory: '512Mi' },
                },
                readinessProbe: probe,
                ...(existingSecret && { envFrom: [{ secretRef: { name: existingSecret } }] }),
              },
            ],
          },
        },
      },
    },
    {
      apiVersion: 'v1',
      kind: 'Service',
      metadata,
      spec: {
        type: 'ClusterIP',
        selector: labels,
        ports: [{ name: 'http', port, targetPort: port }],
      },
    },
  ];
  if (replicas > 1)
    objects.push({
      apiVersion: 'policy/v1',
      kind: 'PodDisruptionBudget',
      metadata,
      spec: { minAvailable: replicas - 1, selector: { matchLabels: labels } },
    });
  if (config.restrictIngress)
    objects.push({
      apiVersion: 'networking.k8s.io/v1',
      kind: 'NetworkPolicy',
      metadata,
      spec: {
        podSelector: { matchLabels: labels },
        policyTypes: ['Ingress'],
        ingress: [{ from: [{ podSelector: {} }], ports: [{ protocol: 'TCP', port }] }],
      },
    });
  return {
    files: [
      {
        path: 'infra/workload.json',
        content: JSON.stringify({ apiVersion: 'v1', kind: 'List', items: objects }, null, 2) + '\n',
      },
    ],
    commands: ['kubectl apply --dry-run=client --validate=false -f infra/workload.json'],
    notes: [
      'Render only. No cluster changes are made; the command is an optional client-side dry run.',
      'Use an existing dedicated namespace, compatible non-root image and secret references.',
      'Review ingress/TLS, network policy, storage, observability, availability and server-side validation before deployment.',
      'This is a generic HTTP workload; use application-specific migration and worker orchestration separately.',
    ],
  };
}
