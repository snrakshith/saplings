import type { RuntimeScope } from './scope.js';

export type WebsiteScope = RuntimeScope;
export type StaticFramework = 'static' | 'vite' | 'astro';
export type WebsitePlan = {
  repository: string;
  commit: string;
  framework: StaticFramework;
  root: string;
  output: string;
  preview: string | null;
  variables: Record<string, string>;
  secrets: Record<string, string>;
};
export type WebsiteStatus = 'awaiting-approval' | 'queued' | 'running' | 'ready' | 'dead';
export type WebsiteRelease = {
  id: string;
  plan: WebsitePlan;
  status: WebsiteStatus;
  requestedBy: string;
  approvedBy: string | null;
  createdAt: number;
  attempts: number;
  manifest: ArtifactManifest | null;
  artifactPrefix: string | null;
};
export type ArtifactManifest = {
  files: { path: string; bytes: number; sha256: string }[];
  digest: string;
};
export type WebsiteTarget = { revision: number; releaseId: string | null };
export type WebsiteDomainDispatch = {
  action: 'certificate' | 'certificate-validation' | 'distribution' | 'dns' | 'invalidation';
  state: 'claimed' | 'completed' | 'unknown';
  count: number;
};
export type WebsiteDomain = {
  dispatch?: WebsiteDomainDispatch[];
  domain: string;
  status: 'pending' | 'verified';
  challenge: { name: string; value: string };
};
export type WebsiteInventoryQuery = { cursor?: string; status?: WebsiteStatus };
export type WebsiteInventory = {
  nextCursor?: string | null;
  releases: WebsiteRelease[];
  target: WebsiteTarget;
  domains: WebsiteDomain[];
};

export type WebsiteEvent = { sequence: number; status: WebsiteStatus; attempt: number; at: number };
export const websiteBuildStages = [
  'build-started',
  'build-completed',
  'upload-started',
  'upload-verified',
  'attempt-failed',
] as const;
export type WebsiteBuildStage = (typeof websiteBuildStages)[number];
export type WebsiteBuildLog = {
  sequence: number;
  attempt: number;
  stage: WebsiteBuildStage;
  at: number;
};
export const websiteBuildDiagnosticCodes = [
  'source-verified',
  'lockfile-validated',
  'sandbox-validated',
  'build-command-completed',
  'archive-validated',
  'source-rejected',
  'dependencies-failed',
  'compiler-failed',
  'output-invalid',
  'sandbox-failed',
  'runner-failed',
  'upload-failed',
  'settlement-failed',
  'cancelled',
] as const;
export type WebsiteBuildDiagnosticCode = (typeof websiteBuildDiagnosticCodes)[number];
export type WebsiteBuildDiagnostic = {
  sequence: number;
  attempt: number;
  code: WebsiteBuildDiagnosticCode;
  at: number;
};
export type WebsiteHistory = {
  releaseId: string;
  events: WebsiteEvent[];
  promotions: { revision: number; at: number }[];
  buildLogs: WebsiteBuildLog[];
  diagnostics?: WebsiteBuildDiagnostic[];
};

export type WebsitePreview = {
  preview: string;
  revision: number;
  releaseId: string | null;
  retired: boolean;
  suspended?: boolean;
  requiresSelection?: boolean;
};

export const mobilePlatforms = ['android', 'ios'] as const;
export const mobileFrameworks = ['expo', 'bare'] as const;
export type MobilePlatform = (typeof mobilePlatforms)[number];
export type MobileFramework = (typeof mobileFrameworks)[number];
export type MobileReleaseRequest = {
  repository: string;
  commit: string;
  platform: MobilePlatform;
  framework: MobileFramework;
  channel: string;
  signingRef: string;
  rolloutPercent?: number;
  profileId?: string;
  androidApplicationId?: string;
  iosBundleId?: string;
} & (
  | { releaseKind?: 'native'; runtimeVersion?: never }
  | { releaseKind: 'ota'; runtimeVersion: string }
);
export type ContainerRequest = {
  image: string;
  port: number;
  target: 'eks' | 'ecs';
  runtime: 'node' | 'ssr' | 'container';
  healthPath?: string;
  replicas?: number;
  maxReplicas?: number;
  cpu?: number;
  memoryMiB?: number;
};

export type FlowRequest =
  | { kind: 'mobile'; name: string; spec: MobileReleaseRequest }
  | { kind: 'container'; name: string; spec: ContainerRequest };

/** Scope comes exclusively from the authenticated Podium route. */
export type MobileProjectProfileInput = {
  id: string;
  name: string;
  repository: string;
  framework: MobileFramework;
  androidApplicationId?: string;
  iosBundleId?: string;
};
export type MobileProjectProfile = MobileProjectProfileInput & {
  createdAt: number;
  createdBy: string;
};

/** Configured publication/selection evidence, not device installation statistics. */
export type OtaRolloutSelection = {
  revision: number;
  operationId: string;
  baselineId: string | null;
  percent: number;
  actor: string;
  at: number;
};
export type OtaRolloutView = {
  state: 'available' | 'unavailable';
  mode: 'fixture' | null;
  published: boolean;
  selection: OtaRolloutSelection | null;
};
