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
export type ArtifactManifest = { files: { path: string; bytes: number; sha256: string }[]; digest: string };
export type WebsiteTarget = { revision: number; releaseId: string | null };
export type WebsiteDomain = { domain: string; status: 'pending' | 'verified'; challenge: { name: string; value: string } };
export type WebsiteInventory = { releases: WebsiteRelease[]; target: WebsiteTarget; domains: WebsiteDomain[] };

export type WebsiteEvent = { sequence:number; status:WebsiteStatus; attempt:number; at:number };
export const websiteBuildStages = ['build-started','build-completed','upload-started','upload-verified','attempt-failed'] as const;
export type WebsiteBuildStage = typeof websiteBuildStages[number];
export type WebsiteBuildLog = {sequence:number;attempt:number;stage:WebsiteBuildStage;at:number};
export const websiteBuildDiagnosticCodes = ["source-verified","lockfile-validated","sandbox-validated","build-command-completed","archive-validated","source-rejected","dependencies-failed","compiler-failed","output-invalid","sandbox-failed","runner-failed","upload-failed","settlement-failed","cancelled"] as const;
export type WebsiteBuildDiagnosticCode = typeof websiteBuildDiagnosticCodes[number];
export type WebsiteBuildDiagnostic = {sequence:number;attempt:number;code:WebsiteBuildDiagnosticCode;at:number};
export type WebsiteHistory = { releaseId:string; events:WebsiteEvent[]; promotions:{revision:number;at:number}[]; buildLogs:WebsiteBuildLog[]; diagnostics?:WebsiteBuildDiagnostic[] };

export type WebsitePreview = {preview:string;revision:number;releaseId:string|null;retired:boolean;suspended?:boolean;requiresSelection?:boolean};

export const runtimeKinds = ['container','mobile','database','backup','restore','resize','rotate','delete','scheduled-job'] as const;
export type RuntimeKind = (typeof runtimeKinds)[number];
export type RuntimeDomain = 'flow' | 'altair';
export type RuntimeScope = { projectId:string; tenantId:string; environment:string };
export type RuntimePlan = { kind:RuntimeKind; name:string; spec:Record<string,unknown> };
export type RuntimeStatus = 'proposed'|'approved'|'cancelled'|'running'|'succeeded'|'failed'|'unknown';
export type RuntimeOperation = {
 id:string; plan:RuntimePlan; status:RuntimeStatus; revision:number; requestedBy:string;
 approvedBy:string|null; createdAt:number; updatedAt:number; outcome:string|null;
};
export type RuntimeEvent = { revision:number; status:RuntimeStatus; actor:string; at:number };
export const runtimeDomain = (kind:RuntimeKind):RuntimeDomain => kind==='container'||kind==='mobile'?'flow':'altair';

export type DeliveryCapability = { name: string; status: 'integration-pending' | 'planned' };
export type DeliveryPlatform = {
  projectId: string;
  tenantId: string;
  environment: string;
  flow: DeliveryCapability[];
  altair: DeliveryCapability[];
};

export type RuntimeInventory = {operations:RuntimeOperation[];summary:Record<RuntimeStatus,number>;offerings:unknown[]};
export type RuntimePreview = {plan:RuntimePlan;rendered:unknown;applied:false};

/** Observed, read-only PostgreSQL health; unavailable/unknown never claim zero replication. */
export type PostgresHealthView = {
 state:'ready'|'degraded'|'missing'|'unknown'|'unavailable';
 observedAt:number|null;
 instances:number|null;
 readyInstances:number|null;
 replicas:number|null;
 streamingReplicas:number|null;
 maxReplayLagBytes:number|null;
 tls:boolean|null;
 writable:boolean|null;
};
