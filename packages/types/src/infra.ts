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
  validate(target: DeploymentTarget, workload: WorkloadInput): Promise<void>;
  apply(target: DeploymentTarget, workload: WorkloadInput, operationId: string): Promise<void>;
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
