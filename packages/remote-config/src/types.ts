import type { ConfigSchema } from './governance.js';

export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type Document = { [key: string]: JsonValue };
export type Environment = 'development' | 'staging' | 'production';
export type ReviewPolicy =
  'operator' | 'distinct-reviewer' | Record<Environment, 'operator' | 'distinct-reviewer'>;
export type Scope = { projectId: string; environment: Environment; tenantId: string };
export type Actor = Scope & { actorId: string; permissions: readonly string[] };
export type Definition = {
  audience: 'public' | 'signed-in';
  validate: (value: Document) => boolean;
  schema?: ConfigSchema;
  /** Opt in to feature flag cohort binding and reference-fenced archive. */
  flag?: boolean;
  targetAttributes?: Readonly<Record<string, 'string' | 'number' | 'boolean'>>;
};
export type Revision = {
  id: string;
  number: number;
  base: number | null;
  state: 'draft' | 'submitted' | 'published' | 'rejected';
  value: Document;
  schema?: ConfigSchema;
  author: string;
  reviewer?: string;
  promotion?: { environment: Environment; revision: number; digest: string };
  at: string;
};
export interface Records {
  get<T>(tenant: string, collection: string, id: string): Promise<T | undefined>;
  put<T extends { id: string }>(tenant: string, collection: string, record: T): Promise<void>;
}
export interface ConfigStore extends Records {
  transaction<T>(tenant: string, run: (tx: Records) => Promise<T>): Promise<T>;
}

/** Signed by the host transport for cross-runtime point-in-time comparison and draft promotion. */
export type RuntimeSnapshot = {
  scope: Scope;
  key: string;
  revision: number;
  schemaVersion: number | null;
  value: Document;
  digest: string;
  schema: ConfigSchema | null;
  audience: Definition['audience'];
};
