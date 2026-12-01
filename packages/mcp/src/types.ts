export interface PackageEntry {
  name: string;
  version: string;
  description: string;
  exports: string[];
  dependencies: Record<string, string>;
  readme: string;
  declarations?: string | null;
  declarationSnapshot?: { files: GeneratedFile[]; incomplete: boolean };
}

export interface PackageSnapshot {
  packages: PackageEntry[];
  templates?: Record<string, GeneratedFile[]>;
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
  run(args: Arguments): unknown | Promise<unknown>;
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
