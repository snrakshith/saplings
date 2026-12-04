import type { InfrastructurePlan, WorkloadInput } from './workload.js';

export interface InfisicalBinding {
  namespace: string;
  name: string;
  environment: WorkloadInput['environment'];
  address: string;
  projectSlug: string;
  serviceAccount: string;
  identityReference: string;
  secretPath: string;
  targetSecret: string;
  refreshSeconds?: number;
}

const dns = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const reserved = new Set(['default', 'kube-system', 'kube-public', 'kube-node-lease']);
const environments = { development: 'dev', staging: 'staging', production: 'prod' } as const;
const apiVersion = 'secrets.infisical.com/v1beta1';

/** Native operator v2. Auth and secret values never enter the generated plan. */
export function createInfisicalPlan(input: InfisicalBinding): InfrastructurePlan {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw Error('Invalid Infisical binding');
  const {
    namespace,
    name,
    environment,
    address,
    projectSlug,
    serviceAccount,
    identityReference,
    secretPath,
    targetSecret,
    refreshSeconds = 60,
  } = input;
  const allowed = [
    'namespace',
    'name',
    'environment',
    'address',
    'projectSlug',
    'serviceAccount',
    'identityReference',
    'secretPath',
    'targetSecret',
    'refreshSeconds',
  ];
  if (
    Object.keys(input).some((key) => !allowed.includes(key)) ||
    [namespace, name, projectSlug, serviceAccount, identityReference, targetSecret].some(
      (value) => typeof value !== 'string' || !dns.test(value),
    ) ||
    name.length > 52 ||
    reserved.has(namespace) ||
    identityReference === targetSecret ||
    typeof environment !== 'string' ||
    !Object.hasOwn(environments, environment) ||
    typeof address !== 'string' ||
    address.length > 253 ||
    !/^https:\/\/[a-z0-9][a-z0-9.-]+(?::[0-9]{1,5})?\/?$/.test(address) ||
    typeof secretPath !== 'string' ||
    secretPath.length > 256 ||
    !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(secretPath) ||
    !Number.isSafeInteger(refreshSeconds) ||
    refreshSeconds < 30 ||
    refreshSeconds > 3600
  )
    throw Error('Invalid Infisical binding');
  const url = new URL(address);
  if (
    url.hostname.split('.').length < 2 ||
    !url.hostname.split('.').every((label) => dns.test(label))
  )
    throw Error('Invalid Infisical service hostname');
  const connection = name + '-connection';
  const auth = name + '-auth';
  const ref = (resourceName: string) => ({ name: resourceName, namespace });
  const items = [
    {
      apiVersion,
      kind: 'InfisicalConnection',
      metadata: ref(connection),
      spec: { address: url.origin },
    },
    {
      apiVersion,
      kind: 'InfisicalAuth',
      metadata: ref(auth),
      spec: {
        infisicalConnectionRef: ref(connection),
        method: 'kubernetes',
        kubernetes: {
          identityIdRef: { ...ref(identityReference), key: 'identityId' },
          serviceAccountRef: ref(serviceAccount),
        },
      },
    },
    {
      apiVersion,
      kind: 'InfisicalStaticSecret',
      metadata: ref(name),
      spec: {
        infisicalAuthRef: ref(auth),
        syncOptions: { refreshInterval: refreshSeconds + 's', instantUpdates: false },
        sources: [{ projectSlug, environmentSlug: environments[environment], secretPath }],
        targets: [{ ...ref(targetSecret), kind: 'Secret', creationPolicy: 'Owner' }],
      },
    },
  ];
  return {
    files: [
      {
        path: 'infra/secrets/' + name + '.json',
        content: JSON.stringify({ apiVersion: 'v1', kind: 'List', items }, null, 2) + '\n',
      },
    ],
    commands: [],
    notes: [
      'Requires the Infisical v2 operator, dedicated service account and an existing identityId reference.',
      'Bind the machine identity to this namespace, service account, environment and exact secret path.',
      'Use the resulting native Secret in workload existingSecret and enable Infisical auto-reload.',
      'Use a trusted HTTPS endpoint; never permit untrusted tenants to create or edit auth resources.',
      'Rotation of upstream credentials requires a configured Infisical rotation policy and overlap.',
      'Owner policy deletes the synced Secret if its sync resource is deleted. Review before pruning.',
    ],
  };
}
