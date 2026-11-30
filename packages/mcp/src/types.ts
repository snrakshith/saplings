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
