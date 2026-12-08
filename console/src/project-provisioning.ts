/** Wire contracts shared by the server and the wizard. No provider credentials or source contents. */
export const existingCategories = [
  'api-as-a-service',
  'internal-enterprise-tools',
  'mobile-saas',
] as const;
export type CategoryId = (typeof existingCategories)[number];
export type Foundation = 'starter' | 'local';
export type ProvisioningInput = {
  id: string;
  name: string;
  description?: string;
  category: CategoryId;
  foundation: Foundation;
  owner: string;
  repository: string;
  visibility: 'private';
};
export type TemplateChoice = {
  id: CategoryId;
  scope: string;
  remaining: string;
  foundation: Foundation;
  available: boolean;
};
export type SourceFile = { path: string; sha256: string; bytes: number };
export type ProvisioningPreview = {
  id: string;
  digest: string;
  input: ProvisioningInput;
  sourceCommit: string | null;
  snapshotDigest: string;
  manifest: SourceFile[];
  expiresAt: number;
  provenance?: {
    assetDigest: string;
    packages: { name: string; version: string }[];
    archiveSha256: string;
    fileMode: '100644';
    substitutions: { applicationName: string; foundation: Foundation };
  };
  qualification?: { version: string; workflowCount: number; blockers: string[] };
};
export type MockOperation = {
  id: string;
  previewId: string;
  digest: string;
  input: ProvisioningInput;
  mode: 'mock';
  status: 'mock_completed';
  createdAt: number;
  receipt: string;
  steps: { stage: string; status: 'simulated' }[];
};
export type ProvisioningOptions = {
  templates: TemplateChoice[];
  owners: string[];
  mockEnabled: boolean;
  liveEnabled: boolean;
  mockPipelineEnabled?: boolean;
  backgroundLiveEnabled?: boolean;
  qualifiedCategories?: CategoryId[];
};

export type CiEvidence = {
  mode: 'live' | 'mock';
  commit: string;
  status: 'pending' | 'passed' | 'failed' | 'unavailable' | 'simulated';
  runs: { id: string; name: string; status: string; conclusion: string | null }[];
};
export type ProvisionedProjectSummary = {
  projectId: string;
  componentId: string;
  name: string;
  description?: string;
  category: CategoryId;
  foundation: Foundation;
  repository: RepositoryReceipt;
  commit: string;
  sourceCommit: string;
  digest: string;
  registeredAt: number;
  ci?: CiEvidence & { observedAt: number };
  runtimeStatus: 'not-verified';
  securityStatus: 'not-verified';
};
export type RepositoryReceipt = { id: string; url: string; branch: string; cloneUrl?: string };
export type ProviderReadiness = {
  mode: 'live' | 'mock';
  owner: string;
  installationId?: string;
  status: 'ready' | 'denied' | 'unknown';
  privateOnly: true;
  checks: string[];
};
export type LiveStage = 'create' | 'publish' | 'verify' | 'govern' | 'register';
export type LiveOperation = {
  id: string;
  actor: string;
  input: ProvisioningInput;
  previewId: string;
  digest: string;
  sourceCommit: string;
  snapshotDigest: string;
  mode: 'live' | 'mock';
  state: 'queued' | 'running' | 'reconciliation_required' | 'failed' | 'cancelled' | 'succeeded';
  stage: LiveStage;
  repository?: RepositoryReceipt;
  commit?: string;
  createdAt: number;
  updatedAt: number;
  reason?: string;
  claim?: string;
  leaseUntil?: number;
  version?: number;
  candidateCommit?: string;
  ci?: CiEvidence & { observedAt: number };
  retryAfter?: number;
  failureCode?: 'conflict' | 'unknown' | 'denied' | 'rate_limited';
  registration?: { kind: 'live' | 'mock'; projectId: string; componentId: string };
  journal: {
    stage: LiveStage;
    outcome: 'started' | 'completed' | 'uncertain' | 'failed';
    at: number;
  }[];
};
