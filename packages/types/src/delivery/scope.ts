export const runtimeKinds = [
  'container',
  'mobile',
  'database',
  'backup',
  'restore',
  'resize',
  'rotate',
  'delete',
  'scheduled-job',
] as const;
export type RuntimeKind = (typeof runtimeKinds)[number];
export type RuntimeDomain = 'flow' | 'altair';
export type RuntimeScope = { projectId: string; tenantId: string; environment: string };
export type RuntimePlan = { kind: RuntimeKind; name: string; spec: Record<string, unknown> };
export type RuntimeStatus =
  'proposed' | 'approved' | 'cancelled' | 'running' | 'succeeded' | 'failed' | 'unknown';
export type RuntimeOperation = {
  id: string;
  plan: RuntimePlan;
  status: RuntimeStatus;
  revision: number;
  requestedBy: string;
  approvedBy: string | null;
  createdAt: number;
  updatedAt: number;
  outcome: string | null;
};
export type RuntimeEvent = { revision: number; status: RuntimeStatus; actor: string; at: number };
export const runtimeDomain = (kind: RuntimeKind): RuntimeDomain =>
  kind === 'container' || kind === 'mobile' ? 'flow' : 'altair';
