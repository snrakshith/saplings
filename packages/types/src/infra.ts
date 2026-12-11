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
  /** Explicit workload resources, in millicores and MiB. Omitted preserves generic defaults. */
  resources?: { cpuMillis: number; memoryMiB: number };
}

export interface DeploymentTarget {
  project: string;
  environment: WorkloadInput['environment'];
  namespace: string;
  name: string;
}

export type DeploymentAction = 'propose' | 'approve' | 'execute' | 'inspect' | 'recover';
export interface DeploymentActor {
  id: string;
}
export type DeploymentAuthorization = (
  actor: DeploymentActor,
  action: DeploymentAction,
  target: DeploymentTarget,
) => boolean | Promise<boolean>;

export interface DeploymentProvider {
  bindingIdentity?(target: DeploymentTarget): Promise<string>;
  absent?(target: DeploymentTarget): Promise<boolean>;
  validate(target: DeploymentTarget, workload: WorkloadInput): Promise<void>;
  apply(
    target: DeploymentTarget,
    workload: WorkloadInput,
    operationId: string,
    bindingIdentity?: string,
  ): Promise<void>;
  matches(target: DeploymentTarget, workload: WorkloadInput): Promise<boolean>;
}

export type DeploymentStatus =
  'proposed' | 'approved' | 'applying' | 'deployed' | 'uncertain' | 'cancelled';
export interface DeploymentRecord {
  target: DeploymentTarget;
  revision: number;
  status: DeploymentStatus;
  workload: WorkloadInput;
  lastDeployed?: WorkloadInput;
  previousDeployed?: WorkloadInput;
  requestedBy: string;
  approvedBy?: string;
  executedBy?: string;
  operationId?: string;
  workerId?: string;
  bindingIdentity?: string;
  recoveredBy?: string;
  cancelledBy?: string;
}

export interface DeploymentStore {
  get(key: string): Promise<DeploymentRecord | undefined>;
  compareAndSwap(
    key: string,
    expectedRevision: number | undefined,
    next: DeploymentRecord,
  ): Promise<boolean>;
}

export interface CommandResult {
  stdout: string;
}

/** Trusted server-side runner: no shell, bounded time/output, nonzero exit rejects. */
export type KubernetesRunner = (args: readonly string[], stdin?: string) => Promise<CommandResult>;

export interface KubernetesBinding {
  target: DeploymentTarget;
  context: string;
  version?: string;
}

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

export interface AwsStateInput {
  project: string;
  environment: WorkloadInput['environment'];
  region: string;
  bucket: string;
  lockTable: string;
  kmsKeyArn: string;
}

export interface DeploymentSql {
  query(
    sql: string,
    parameters: readonly unknown[],
  ): Promise<{ rows: readonly { record?: unknown }[]; rowCount: number | null }>;
}

export type PipelineProfile = 'npm' | 'pnpm';

export type SecurityPipelineProfile = 'source' | 'container';

export interface ManagedIngressInput {
  host: string;
  ingressClass: string;
  tlsSecret: string;
  clusterIssuer: string;
  ingressNamespace: string;
  ingressControllerLabel: string;
}

export interface DriftObservation {
  target: DeploymentTarget;
  revision?: number;
  status: 'in-sync' | 'drifted' | 'not-deployed' | 'unavailable';
}

export interface BackupScheduleInput {
  namespace: string;
  name: string;
  image: string;
  connectionSecret: string;
  backupVolumeClaim: string;
  schedule: 'daily' | 'six-hourly';
}

export type InfrastructureEnvironment = WorkloadInput['environment'];

export interface CostLine {
  resource: string;
  quantity: number;
  unitRate: number;
}
