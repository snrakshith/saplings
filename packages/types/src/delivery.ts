/** Stable public entry point; domain contracts live in the owning delivery modules. */
export * from './delivery/scope.js';
export * from './delivery/flow.js';
export * from './delivery/altair.js';
import type {
  RuntimeOperation,
  RuntimeStatus,
  RuntimePlan,
  RuntimeKind,
} from './delivery/scope.js';
import type { FlowRequest } from './delivery/flow.js';
import type { AltairRequest } from './delivery/altair.js';
export type DomainRequest = FlowRequest | AltairRequest;

export type DeliveryCapability = { name: string; status: 'integration-pending' | 'planned' };
export type DeliveryPlatform = {
  projectId: string;
  tenantId: string;
  environment: string;
  flow: DeliveryCapability[];
  altair: DeliveryCapability[];
};

export type RuntimeInventoryQuery = {
  cursor?: string;
  kind?: RuntimeKind;
  status?: RuntimeStatus;
  resourceId?: string;
};
export type RuntimeInventoryPage = { operations: RuntimeOperation[]; nextCursor: string | null };
export type RuntimeInventory = {
  operations: RuntimeOperation[];
  summary: Record<RuntimeStatus, number>;
  offerings: unknown[];
};
export type RuntimePreview = { plan: RuntimePlan; rendered: unknown; applied: false };

/** Management inventory counts journal records, not current infrastructure or cost. */
export type DeliveryDailyActivity = {
  date: string;
  requested: number;
  succeeded: number;
  failed: number;
  unknown: number;
  cancelled: number;
};
export type DeliveryOutboxSummary = {
  pending: number;
  running: number;
  delivered: number;
  dead: number;
};
export type DeliveryDashboard = {
  outbox?: DeliveryOutboxSummary;
  dailyActivity?: DeliveryDailyActivity[];
  counts: { kind: RuntimeKind; status: RuntimeStatus; count: number }[];
  activity: {
    operationId: string;
    kind: RuntimeKind;
    name: string;
    revision: number;
    status: RuntimeStatus;
    actor: string;
    at: number;
  }[];
  activityLimit: 100;
  basis: 'operation-journal';
};

/** Bounded provider observation, independent of operation journal totals. */
export type DeliveryUsageSample = {
  at: number;
  cpuPercent: number | null;
  memoryMiB: number | null;
  storageGiB: number | null;
};
export type DeliveryObservedResource = {
  name: string;
  kind: RuntimeKind;
  state: 'ready' | 'degraded' | 'pending' | 'missing' | 'unknown';
  operationId: string;
  cpuPercent: number | null;
  memoryMiB: number | null;
  storageGiB: number | null;
  usageHistory?: DeliveryUsageSample[];
};
export type DeliveryObservation = {
  basis: 'provider-observation';
  state: 'available' | 'unavailable' | 'unknown';
  mode: 'live' | 'fixture' | null;
  observedAt: number | null;
  resources: DeliveryObservedResource[];
  alerts: { operationId: string; code: 'degraded' | 'missing' | 'unknown' }[];
};

export const deliveryDiagnosticCodes = [
  'source-verified',
  'build-started',
  'build-completed',
  'artifact-verified',
  'deployment-submitted',
  'health-check-passed',
  'health-check-failed',
  'job-started',
  'job-completed',
  'job-failed',
  'timeout',
  'cancelled',
  'provider-rejected',
  'provider-unknown',
] as const;
export type DeliveryDiagnosticCode = (typeof deliveryDiagnosticCodes)[number];
export type DeliveryOperationDiagnostics = {
  state: 'available' | 'unavailable' | 'unknown';
  mode: 'live' | 'fixture' | null;
  observedAt: number | null;
  events: { sequence: number; at: number; code: DeliveryDiagnosticCode }[];
};
