export const databaseEngines = ['postgres', 'mongodb', 'valkey', 'kafka'] as const;
export const databaseTiers = ['dev', 'standard', 'critical'] as const;
export type DatabaseEngine = (typeof databaseEngines)[number];
export type DatabaseTier = (typeof databaseTiers)[number];
export type AltairServiceProfileInput = { id: string; name: string; repository: string };
export type AltairServiceProfile = AltairServiceProfileInput & {
  createdAt: number;
  createdBy: string;
};
export type DatabaseRequest = { plan: DatabaseTier; serviceId?: string } & (
  | { engine: 'postgres' | 'mongodb' | 'valkey'; storageGiB?: number }
  | { engine: 'kafka'; partitions?: number; replicas?: number; retentionHours?: number }
);
export type ScheduledJobRequest = {
  serviceId?: string;
  image: string;
  schedule: string;
  timeZone?: string;
  overlap?: 'Forbid' | 'Replace';
  timeoutSeconds?: number;
};
/** Observed, read-only PostgreSQL health; unavailable/unknown never claim zero replication. */
export type PostgresHealthView = {
  state: 'ready' | 'degraded' | 'missing' | 'unknown' | 'unavailable';
  observedAt: number | null;
  instances: number | null;
  readyInstances: number | null;
  replicas: number | null;
  streamingReplicas: number | null;
  maxReplayLagBytes: number | null;
  tls: boolean | null;
  writable: boolean | null;
};

export type AltairRequest =
  | { kind: 'database'; name: string; spec: DatabaseRequest }
  | { kind: 'scheduled-job'; name: string; spec: ScheduledJobRequest }
  | {
      kind: 'backup';
      name: string;
      spec: {
        resourceId: string;
        retentionDays?: number;
        schedule?: string;
        encryptionRef: string;
      };
    }
  | {
      kind: 'restore';
      name: string;
      spec: { resourceId: string; backupId: string; targetName: string; pointInTime?: string };
    }
  | { kind: 'resize'; name: string; spec: { resourceId: string; storageGiB: number } }
  | { kind: 'rotate'; name: string; spec: { resourceId: string } }
  | { kind: 'delete'; name: string; spec: { resourceId: string; retainDays: number } };
