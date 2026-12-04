export type Environment = 'development' | 'test' | 'production';
export interface ActorContext {
  tenantId: string;
  actorId: string;
  roles?: string[];
  permissions?: string[];
  attributes?: Record<string, string | number | boolean>;
  correlationId?: string;
  impersonatorId?: string;
}
export type JsonRecord = Record<string, unknown>;
export interface ResourceRecord extends JsonRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
}
export interface ResourceCursor {
  createdAt: string;
  id: string;
}
export interface Store {
  /** Ordered resource pages (createdAt, id), scoped to a single tenant. */
  resourcePage?(
    tenantId: string,
    collection: string,
    limit: number,
    after?: ResourceCursor,
  ): Promise<{ items: ResourceRecord[]; next?: ResourceCursor }>;
  transaction?<T>(tenantId: string, work: (tx: Store) => Promise<T>): Promise<T>;
  page?<T>(
    tenantId: string,
    collection: string,
    limit: number,
    after?: string,
  ): Promise<{ items: T[]; next?: string }>;
  health?(): Promise<void>;
  search?<T>(
    tenantId: string,
    collection: string,
    query: string,
    fields: string[],
    limit: number,
  ): Promise<T[]>;
  claimableJobs?<T>(tenantId: string, at: number, limit: number): Promise<T[]>;
  put<T extends { id: string }>(tenantId: string, collection: string, record: T): Promise<void>;
  get<T>(tenantId: string, collection: string, id: string): Promise<T | undefined>;
  list<T>(tenantId: string, collection: string): Promise<T[]>;
  delete(tenantId: string, collection: string, id: string): Promise<boolean>;
}
