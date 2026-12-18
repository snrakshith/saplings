export interface PackageEntry {
  name: string;
  version: string;
  description: string;
  exports: string[];
  dependencies: Record<string, string>;
  readme: string;
  moduleGuides?: Record<string, string>;
  declarations?: string | null;
  declarationSnapshot?: { files: GeneratedFile[]; incomplete: boolean };
}

export interface ScaffoldProfile {
  id: string;
  description: string;
  packages: string[];
  sources: string[];
  files: string[];
}

export interface AdapterEntry {
  id: string;
  category: string;
  status: 'implemented' | 'existing-partial' | 'planned';
  package?: string;
  entry?: string;
  scope: string;
  liveVerified: boolean;
  setup?: {
    symbol: string;
    kind: 'factory' | 'constructor';
    hostDependencies: string[];
    requiredBindings: string[];
  };
}

export interface PackageSnapshot {
  /** Clean build checkout revision, or null when unavailable; not a signed attestation. */
  sourceCommit?: string | null;
  packages: PackageEntry[];
  templates?: Record<string, GeneratedFile[]>;
  scaffolds?: ScaffoldProfile[];
  adapters?: AdapterEntry[];
}

export interface GeneratedFile {
  path: string;
  content: string;
}

export interface GenerationPlan {
  files: GeneratedFile[];
  commands: string[];
  notes: string[];
}

export type Arguments = Record<string, unknown>;
export type Schema = Record<string, unknown>;

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Schema;
  run(args: Arguments, signal?: AbortSignal): unknown | Promise<unknown>;
}

export interface McpDiscoveryOptions {
  resourceUrl: string;
  issuerUrl: string;
}
export interface AuthorizedHttpOptions {
  authorize: (
    token: string,
  ) => Promise<import('./authorization/index.js').VerifiedMcpPrincipal | undefined>;
  snapshotFor: (
    principal: import('./authorization/index.js').VerifiedMcpPrincipal,
  ) => Promise<PackageSnapshot>;
  discovery?: McpDiscoveryOptions;
}
