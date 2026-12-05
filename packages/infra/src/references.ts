import type { InfrastructureFile, InfrastructurePlan } from './workload.js';

const definitions = {
  aws: {
    description: 'Preview the checked-in OpenTofu AWS infrastructure; never provision resources.',
    commands: [
      'tofu -chdir=infra/opentofu/aws fmt -check -recursive',
      'tofu -chdir=infra/opentofu/aws init -backend=false -lockfile=readonly',
      'tofu -chdir=infra/opentofu/aws validate',
    ],
    notes: ['Review costs, IAM, region, TLS, network isolation and plan before any apply.'],
  },
  'aws-state-bootstrap': {
    description: 'Preview the isolated encrypted AWS state bootstrap root.',
    commands: [
      'tofu -chdir=infra/opentofu/state-bootstrap fmt -check -recursive',
      'tofu -chdir=infra/opentofu/state-bootstrap init -backend=false -lockfile=readonly',
      'tofu -chdir=infra/opentofu/state-bootstrap validate',
    ],
    notes: [
      'Chargeable resources; review bootstrap state, IAM, KMS and locking before provisioning.',
    ],
  },
  'application-helm': {
    description: 'Preview the shared durable application Helm chart and isolated setup jobs.',
    commands: [],
    notes: [
      'Supply reviewed values and secret references before rendering; do not deploy defaults.',
    ],
  },
  operations: {
    description: 'Preview PostgreSQL backup and disposable restore-drill scripts.',
    commands: [
      'bash -n infra/operations/postgres-backup.sh',
      'bash -n infra/operations/postgres-restore-drill.sh',
    ],
    notes: ['Use approved database credentials and an isolated restore target.'],
  },
  'quality-runner': {
    description: 'Preview the isolated quality runner image and Kubernetes job assets.',
    commands: [],
    notes: ['Quality and chaos jobs are non-production only and require operator review.'],
  },
  infisical: {
    description: 'Preview native Infisical operator setup and rotation runbook.',
    commands: [],
    notes: ['Use createInfisicalPlan for namespace-scoped native operator v2 resources.'],
  },
  telemetry: {
    description: 'Preview reviewed upstream telemetry chart rendering and qualification guide.',
    commands: ['bash -n infra/operations/render-telemetry.sh'],
    notes: ['Use createTelemetryStackPlan for values. Render exact reviewed chart archives.'],
  },
  observability: {
    description: 'Preview the shared local telemetry stack, dashboards, alert rule and SLO guide.',
    commands: [
      'docker compose --project-directory . -p saplings-observability -f starter/examples/observability/compose.yaml config --quiet',
    ],
    notes: [
      'Set GRAFANA_ADMIN_PASSWORD securely before validation or startup.',
      'Local-only collector; production requires private access, TLS, retention and alert delivery.',
      'This is a preview of checked-in files; no commands are executed.',
    ],
  },
  helm: {
    description: 'Return the bundled Saplings quality runner Helm chart as an editable preview.',
    commands: [
      'helm lint infra/helm/sapling-quality',
      'helm template quality infra/helm/sapling-quality',
    ],
    notes: [
      'Replace placeholder image and environment values. Does not install or deploy the chart.',
    ],
  },
  kubernetes: {
    description: 'Preview existing canonical Starter API and worker deployment manifests.',
    commands: [],
    notes: [
      'Requires a real image, managed secrets, network policy, TLS, migrations and staging validation.',
    ],
  },
} as const;

export type ReferenceCapability = keyof typeof definitions;
export type ReferenceSource = (id: ReferenceCapability) => InfrastructureFile[];

export function listInfrastructureCapabilities() {
  return (Object.keys(definitions) as ReferenceCapability[]).map((id) => ({
    id,
    description: definitions[id].description,
  }));
}

/** The caller provides an authorized, canonical asset source, not arbitrary file paths. */
export function createReferencePlan(
  id: ReferenceCapability,
  source: ReferenceSource,
): InfrastructurePlan {
  if (!Object.hasOwn(definitions, id)) throw Error('Unknown infrastructure capability');
  const files = source(id);
  if (!Array.isArray(files) || !files.length) throw Error('Infrastructure capability unavailable');
  const seen = new Set<string>();
  for (const file of files) {
    if (
      !file ||
      typeof file.path !== 'string' ||
      (![
        'infra/opentofu/aws/.terraform.lock.hcl',
        'infra/opentofu/state-bootstrap/.terraform.lock.hcl',
      ].includes(file.path) &&
        !file.path.split('/').every((part) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part))) ||
      typeof file.content !== 'string' ||
      seen.has(file.path.toLowerCase())
    )
      throw Error('Invalid infrastructure asset');
    seen.add(file.path.toLowerCase());
  }
  const definition = definitions[id];
  return {
    files: files.map(({ path, content }) => ({ path, content })),
    commands: [...definition.commands],
    notes: [...definition.notes],
  };
}
