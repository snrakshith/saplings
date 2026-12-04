import { validateWorkload, type InfrastructurePlan, type WorkloadInput } from './workload.js';

export type InfrastructureEnvironment = WorkloadInput['environment'];

const profiles = {
  development: { replicas: 1, cpu: '100m', memory: '128Mi', restrictIngress: true },
  staging: { replicas: 2, cpu: '200m', memory: '256Mi', restrictIngress: true },
  production: { replicas: 3, cpu: '250m', memory: '256Mi', restrictIngress: true },
} as const;

export function environmentProfile(environment: InfrastructureEnvironment) {
  if (!Object.hasOwn(profiles, environment)) throw Error('Invalid environment');
  return { ...profiles[environment] };
}

/** Existing ingress controller, TLS secret and external DNS are host prerequisites. */
export function createIngressPlan(
  input: unknown,
  options: { host: string; ingressClass: string; tlsSecret: string },
): InfrastructurePlan {
  const workload = validateWorkload(input);
  const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  if (
    !options ||
    typeof options.host !== 'string' ||
    options.host.length > 253 ||
    !options.host.includes('.') ||
    !options.host.split('.').every((label) => dnsLabel.test(label)) ||
    typeof options.ingressClass !== 'string' ||
    !dnsLabel.test(options.ingressClass) ||
    typeof options.tlsSecret !== 'string' ||
    !dnsLabel.test(options.tlsSecret)
  )
    throw Error('Invalid TLS ingress configuration');
  if (workload.restrictIngress)
    throw Error('Configure ingress controller network policy before exposing this workload');
  const backend = { service: { name: workload.name, port: { number: workload.port } } };
  const manifest = {
    apiVersion: 'networking.k8s.io/v1',
    kind: 'Ingress',
    metadata: { name: workload.name, namespace: workload.namespace },
    spec: {
      ingressClassName: options.ingressClass,
      tls: [{ hosts: [options.host], secretName: options.tlsSecret }],
      rules: [
        {
          host: options.host,
          http: { paths: [{ path: '/', pathType: 'Prefix', backend }] },
        },
      ],
    },
  };
  return {
    files: [{ path: 'infra/ingress.json', content: JSON.stringify(manifest, null, 2) + '\n' }],
    commands: [],
    notes: [
      'Review ingress controller identity, HTTP-to-HTTPS redirect, DNS and TLS renewal.',
      'Configure explicit network policy for the actual ingress controller before deployment.',
    ],
  };
}

/** FinOps arithmetic from host-supplied rates. No implied live AWS quote. */
export interface CostLine {
  resource: string;
  quantity: number;
  unitRate: number;
}

export function estimateMonthlyCost(lines: readonly CostLine[], currency: string) {
  if (!/^[A-Z]{3}$/.test(currency) || !Array.isArray(lines) || lines.length > 200)
    throw Error('Invalid cost estimate');
  const items = lines.map((line) => {
    if (
      !line ||
      typeof line.resource !== 'string' ||
      !line.resource.trim() ||
      line.resource.length > 128 ||
      !Number.isFinite(line.quantity) ||
      line.quantity < 0 ||
      !Number.isFinite(line.unitRate) ||
      line.unitRate < 0
    )
      throw Error('Invalid cost line');
    const amount = line.quantity * line.unitRate;
    if (!Number.isFinite(amount) || amount > 1e12) throw Error('Cost exceeds limit');
    return { ...line, amount };
  });
  return {
    currency,
    items,
    total: items.reduce((sum, line) => sum + line.amount, 0),
    estimateOnly: true,
  };
}

/** Build an External Secrets Operator resource without secret values or cloud credentials. */
export function createExternalSecretPlan(
  input: unknown,
  binding: { store: string; remoteKey: string; property: string; secretKey: string },
): InfrastructurePlan {
  const workload = validateWorkload(input);
  const name = workload.existingSecret;
  const safe = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;
  if (
    !name ||
    !binding ||
    typeof binding.store !== 'string' ||
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(binding.store) ||
    typeof binding.remoteKey !== 'string' ||
    !/^[a-zA-Z0-9/_+=.@-]{1,512}$/.test(binding.remoteKey) ||
    typeof binding.property !== 'string' ||
    !safe.test(binding.property) ||
    typeof binding.secretKey !== 'string' ||
    !safe.test(binding.secretKey)
  )
    throw Error('Invalid external secret reference');
  const resource = {
    apiVersion: 'external-secrets.io/v1',
    kind: 'ExternalSecret',
    metadata: { name, namespace: workload.namespace },
    spec: {
      refreshInterval: '1h',
      secretStoreRef: { name: binding.store, kind: 'SecretStore' },
      target: { name, creationPolicy: 'Owner' },
      data: [
        {
          secretKey: binding.secretKey,
          remoteRef: { key: binding.remoteKey, property: binding.property },
        },
      ],
    },
  };
  return {
    files: [
      { path: 'infra/external-secret.json', content: JSON.stringify(resource, null, 2) + '\n' },
    ],
    commands: [],
    notes: [
      'Requires the External Secrets Operator v1 CRD and a namespace-scoped SecretStore.',
      'Use least-privilege workload identity; verify rotation and application reload separately.',
    ],
  };
}
