import { createAsyncDocumentStore, type AsyncStorageAdapter } from '@saplings/uikit/state';
import type { WorkspaceData } from './types';

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid workspace data');
  return value as Record<string, unknown>;
}
function text(value: unknown, max = 500): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}
function rows(value: unknown, valid: (row: Record<string, unknown>) => boolean, limit = 200) {
  return Array.isArray(value) && value.length <= limit && value.every((row) => valid(object(row)));
}
function oneOf(value: unknown, choices: readonly string[]) {
  return typeof value === 'string' && choices.includes(value);
}
function unique(value: unknown) {
  return Array.isArray(value) && new Set(value.map((row) => object(row).id)).size === value.length;
}
export function parseWorkspace(value: unknown): WorkspaceData {
  const d = object(value);
  const p = object(d.profile);
  const settings = object(d.preferences);
  // Preserve existing v1 local documents when adding release policy.
  const rollout = object(d.rollout ?? { enabled: false, percentage: 100, minimumVersion: '0.1.0' });
  if (
    d.version !== 1 ||
    typeof rollout.enabled !== 'boolean' ||
    typeof rollout.percentage !== 'number' ||
    !Number.isSafeInteger(rollout.percentage) ||
    rollout.percentage < 0 ||
    rollout.percentage > 100 ||
    typeof rollout.minimumVersion !== 'string' ||
    !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(rollout.minimumVersion) ||
    !text(p.name, 80) ||
    !text(p.workspace, 80) ||
    !text(p.role, 80) ||
    !oneOf(settings.theme, ['system', 'light', 'dark']) ||
    !oneOf(settings.language, ['en', 'hi']) ||
    !['largeText', 'analytics', 'notifications', 'experimental'].every(
      (key) => typeof settings[key] === 'boolean',
    ) ||
    !oneOf(d.plan, ['free', 'pro']) ||
    typeof d.deviceRegistered !== 'boolean' ||
    !rows(
      d.tasks,
      (r) =>
        text(r.id, 100) &&
        text(r.title, 100) &&
        oneOf(r.priority, ['low', 'medium', 'high']) &&
        typeof r.completed === 'boolean',
    ) ||
    !unique(d.tasks) ||
    !rows(
      d.notifications,
      (r) => text(r.id, 100) && text(r.title, 100) && text(r.body) && typeof r.read === 'boolean',
    ) ||
    !unique(d.notifications) ||
    !rows(d.feedback, (r) => text(r.id, 100) && text(r.message), 100) ||
    !unique(d.feedback) ||
    !rows(
      d.plans,
      (r) => oneOf(r.id, ['free', 'pro']) && text(r.name, 80) && text(r.description),
      2,
    ) ||
    !unique(d.plans) ||
    !rows(d.faq, (r) => text(r.question) && text(r.answer), 30)
  )
    throw new Error('Invalid workspace data');
  return { ...d, rollout } as unknown as WorkspaceData;
}

export function createWorkspaceRepository(storage: AsyncStorageAdapter, seed: unknown) {
  return createAsyncDocumentStore({
    storage,
    key: 'saplings.local-workspace.v1',
    seed: parseWorkspace(seed),
    parse: parseWorkspace,
  });
}
