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
  liveEnabled: false;
};
