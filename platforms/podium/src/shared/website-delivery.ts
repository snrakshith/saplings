export type WebsiteScope = { projectId: string; tenantId: string; environment: string };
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
export type WebsiteHistory = { releaseId:string; events:WebsiteEvent[]; promotions:{revision:number;at:number}[]; buildLogs:WebsiteBuildLog[] };

export type WebsitePreview = {preview:string;revision:number;releaseId:string|null;retired:boolean};
