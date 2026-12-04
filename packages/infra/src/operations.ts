import { deploymentKey, type DeploymentActor, type DeploymentTarget } from './lifecycle.js';
import { createIngressPlan } from './profiles.js';
import { validateWorkload, type InfrastructurePlan } from './workload.js';

const dns = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const label = /^[a-zA-Z0-9](?:[a-zA-Z0-9_.-]{0,61}[a-zA-Z0-9])?$/;
const digest = /^[a-z0-9][a-z0-9._:/-]*@sha256:[a-f0-9]{64}$/;
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';

export interface ManagedIngressInput {
  host: string;
  ingressClass: string;
  tlsSecret: string;
  clusterIssuer: string;
  ingressNamespace: string;
  ingressControllerLabel: string;
}

/** DNS and certificate reconciliation via existing cert-manager and ExternalDNS controllers. */
export function createManagedIngressPlan(
  input: unknown,
  options: ManagedIngressInput,
): InfrastructurePlan {
  const workload = validateWorkload(input);
  if (
    !options ||
    [options.clusterIssuer, options.ingressNamespace].some(
      (value) => typeof value !== 'string' || !dns.test(value),
    ) ||
    typeof options.ingressControllerLabel !== 'string' ||
    !label.test(options.ingressControllerLabel) ||
    !workload.restrictIngress
  )
    throw Error('Managed ingress requires explicit ingress isolation and controller identity');
  const base = createIngressPlan({ ...workload, restrictIngress: false }, options);
  const ingress = JSON.parse(base.files[0].content);
  ingress.metadata.annotations = {
    'external-dns.alpha.kubernetes.io/hostname': options.host,
  };
  const certificate = {
    apiVersion: 'cert-manager.io/v1',
    kind: 'Certificate',
    metadata: { name: workload.name, namespace: workload.namespace },
    spec: {
      secretName: options.tlsSecret,
      dnsNames: [options.host],
      issuerRef: { name: options.clusterIssuer, kind: 'ClusterIssuer', group: 'cert-manager.io' },
    },
  };
  const policy = {
    apiVersion: 'networking.k8s.io/v1',
    kind: 'NetworkPolicy',
    metadata: { name: workload.name.slice(0, 54) + '-ingress', namespace: workload.namespace },
    spec: {
      podSelector: {
        matchLabels: {
          'app.kubernetes.io/name': workload.name,
          'saplings.io/environment': workload.environment,
        },
      },
      policyTypes: ['Ingress'],
      ingress: [
        {
          from: [
            {
              namespaceSelector: {
                matchLabels: { 'kubernetes.io/metadata.name': options.ingressNamespace },
              },
              podSelector: {
                matchLabels: { 'app.kubernetes.io/name': options.ingressControllerLabel },
              },
            },
          ],
          ports: [{ protocol: 'TCP', port: workload.port }],
        },
      ],
    },
  };
  return {
    files: [
      { path: 'infra/ingress.json', content: json(ingress) },
      { path: 'infra/certificate.json', content: json(certificate) },
      { path: 'infra/ingress-policy.json', content: json(policy) },
    ],
    commands: [],
    notes: [
      'Requires an approved ingress controller, cert-manager ClusterIssuer and ExternalDNS.',
      'Restrict DNS controller IAM to approved zones and use unique TXT ownership per cluster.',
      'Verify the actual ingress controller pod label, HTTPS redirects, DNS propagation and renewal.',
      'Kubernetes policies are additive; remove unexpected policies through a reviewed change.',
    ],
  };
}

export interface DriftObservation {
  target: DeploymentTarget;
  revision?: number;
  status: 'in-sync' | 'drifted' | 'not-deployed' | 'unavailable';
}

/** Bounded read-only inventory sweep; caller supplies trusted inventory and scheduler. */
export async function inspectDeploymentInventory(
  controller: {
    inspect(
      actor: DeploymentActor,
      target: DeploymentTarget,
    ): Promise<{
      record: { revision: number; status: string };
      drifted?: boolean;
    }>;
  },
  actor: DeploymentActor,
  targets: readonly DeploymentTarget[],
): Promise<DriftObservation[]> {
  if (!Array.isArray(targets) || targets.length > 100) throw Error('Invalid drift inventory');
  const keys = targets.map(deploymentKey);
  if (new Set(keys).size !== keys.length) throw Error('Duplicate drift target');
  const result: DriftObservation[] = [];
  for (const target of targets) {
    const scope = { ...target };
    try {
      const { record, drifted } = await controller.inspect(actor, scope);
      result.push({
        target: scope,
        revision: record.revision,
        status:
          record.status !== 'deployed'
            ? 'not-deployed'
            : drifted === undefined
              ? 'unavailable'
              : drifted
                ? 'drifted'
                : 'in-sync',
      });
    } catch {
      result.push({ target: scope, status: 'unavailable' });
    }
  }
  return result;
}

export interface BackupScheduleInput {
  namespace: string;
  name: string;
  image: string;
  connectionSecret: string;
  backupVolumeClaim: string;
  schedule: 'daily' | 'six-hourly';
}

/** Schedule logical backup on a pre-provisioned encrypted PVC using a reviewed pg client image. */
export function createBackupSchedulePlan(input: BackupScheduleInput): InfrastructurePlan {
  if (!input || typeof input !== 'object') throw Error('Invalid backup schedule');
  const { namespace, name, image, connectionSecret, backupVolumeClaim, schedule } = input;
  if (
    [namespace, name, connectionSecret, backupVolumeClaim].some(
      (value) => typeof value !== 'string' || !dns.test(value),
    ) ||
    name.length > 42 ||
    ['default', 'kube-system', 'kube-public', 'kube-node-lease'].includes(namespace) ||
    typeof image !== 'string' ||
    image.length > 512 ||
    !digest.test(image) ||
    !['daily', 'six-hourly'].includes(schedule)
  )
    throw Error('Invalid backup schedule');
  const script = [
    'umask 077',
    ': "${PGHOST:?}" "${PGDATABASE:?}" "${PGUSER:?}"',
    'cp /run/credentials/pgpass /tmp/pgpass && chmod 600 /tmp/pgpass',
    'export PGSSLMODE=verify-full PGPASSFILE=/tmp/pgpass PGSSLROOTCERT=/run/credentials/ca.crt',
    'file="$(mktemp /backup/saplings-XXXXXXXX.dump)"',
    'trap \'rm -f "$file" "$file.sha256"\' EXIT',
    'test "$(psql -XAtq -v ON_ERROR_STOP=1 -c \'SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = current_user\')" = t',
    'pg_dump --format=custom --no-owner --no-acl --file="$file"',
    'pg_restore --list "$file" >/dev/null',
    '(cd /backup && sha256sum "$(basename "$file")" > "$(basename "$file").sha256")',
    'trap - EXIT',
  ].join('\n');
  const manifest = {
    apiVersion: 'batch/v1',
    kind: 'CronJob',
    metadata: { namespace, name },
    spec: {
      schedule: schedule === 'daily' ? '0 2 * * *' : '0 */6 * * *',
      timeZone: 'Etc/UTC',
      suspend: true,
      concurrencyPolicy: 'Forbid',
      startingDeadlineSeconds: 600,
      successfulJobsHistoryLimit: 3,
      failedJobsHistoryLimit: 3,
      jobTemplate: {
        spec: {
          backoffLimit: 0,
          activeDeadlineSeconds: 7200,
          template: {
            spec: {
              restartPolicy: 'Never',
              automountServiceAccountToken: false,
              securityContext: {
                runAsNonRoot: true,
                runAsUser: 1000,
                runAsGroup: 1000,
                fsGroup: 1000,
                seccompProfile: { type: 'RuntimeDefault' },
              },
              containers: [
                {
                  name: 'backup',
                  image,
                  command: ['/bin/sh', '-ec', script],
                  env: ['PGHOST', 'PGDATABASE', 'PGUSER'].map((key) => ({
                    name: key,
                    valueFrom: { secretKeyRef: { name: connectionSecret, key } },
                  })),
                  securityContext: {
                    allowPrivilegeEscalation: false,
                    readOnlyRootFilesystem: true,
                    capabilities: { drop: ['ALL'] },
                  },
                  resources: {
                    requests: { cpu: '100m', memory: '128Mi' },
                    limits: { cpu: '1', memory: '512Mi' },
                  },
                  volumeMounts: [
                    { name: 'credentials', mountPath: '/run/credentials', readOnly: true },
                    { name: 'backup', mountPath: '/backup' },
                    { name: 'tmp', mountPath: '/tmp' },
                  ],
                },
              ],
              volumes: [
                {
                  name: 'credentials',
                  secret: {
                    secretName: connectionSecret,
                    defaultMode: 288,
                    items: [
                      { key: 'pgpass', path: 'pgpass' },
                      { key: 'ca.crt', path: 'ca.crt' },
                    ],
                  },
                },
                { name: 'backup', persistentVolumeClaim: { claimName: backupVolumeClaim } },
                { name: 'tmp', emptyDir: { sizeLimit: '64Mi' } },
              ],
            },
          },
        },
      },
    },
  };
  return {
    files: [{ path: 'infra/backup/' + name + '.json', content: json(manifest) }],
    commands: [],
    notes: [
      'Suspended by default. Review and enable only after verifying the dedicated backup identity.',
      'The dedicated Secret is group-readable by the backup pod; pgpass is copied into private scratch storage.',
      'Require verified TLS, encrypted storage, isolated backup retention and off-cluster copies.',
      'A readable dump is not a restore test. Run the disposable restore drill and measure RPO/RTO.',
    ],
  };
}
