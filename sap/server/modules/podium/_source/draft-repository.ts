import type {
  ConfigPair,
  EnvironmentPlatformDraft,
  Project,
  ProjectSummary,
  Tenant,
  TenantSummary,
} from '../contracts.js';
import type { Environment } from '../environments.js';
import type { DomainId, SetupDraft, SetupValues, TenantSetup } from '../onboarding.js';
import type { ConsoleStore } from './store.js';
type Awaitable<T> = T | Promise<T>;
export interface DraftRepository {
  projects(): Awaitable<ProjectSummary[]>;
  project(id: string): Awaitable<Project>;
  addProject(project: Project): Awaitable<Project>;
  renameProject(id: string, expectedName: string, name: string): Awaitable<Project>;
  tenant(projectId: string, tenantId: string): Awaitable<Tenant>;
  addTenant(projectId: string, tenant: TenantSummary, pair: ConfigPair): Awaitable<Tenant>;
  renameTenant(
    projectId: string,
    tenantId: string,
    revision: number,
    name: string,
  ): Awaitable<Tenant>;
  saveTenant(
    projectId: string,
    tenantId: string,
    revision: number,
    pair: ConfigPair,
  ): Awaitable<Tenant>;
  setup(projectId: string, tenantId: string): Awaitable<TenantSetup>;
  environmentSetup(
    projectId: string,
    tenantId: string,
    environment: Environment,
  ): Awaitable<TenantSetup>;
  saveSetup(
    projectId: string,
    tenantId: string,
    domain: DomainId,
    revision: number,
    values: SetupValues,
  ): Awaitable<SetupDraft>;
  saveEnvironmentSetup(
    projectId: string,
    tenantId: string,
    environment: Environment,
    domain: DomainId,
    revision: number,
    values: SetupValues,
  ): Awaitable<SetupDraft>;
  environmentPlatform(
    projectId: string,
    tenantId: string,
    environment: Environment,
  ): Awaitable<EnvironmentPlatformDraft | null>;
  platformPromotion(
    projectId: string,
    tenantId: string,
    environment: Environment,
  ): Awaitable<unknown>;
  saveEnvironmentPlatform(
    projectId: string,
    tenantId: string,
    environment: Environment,
    revision: number,
    config: ConfigPair,
  ): Awaitable<EnvironmentPlatformDraft>;
  platformReview(
    projectId: string,
    tenantId: string,
    environment: Environment,
  ): Awaitable<{
    draft: EnvironmentPlatformDraft | null;
    digest: string | null;
    review: Record<string, unknown> | null;
  }>;
  reviewPlatform(
    projectId: string,
    tenantId: string,
    environment: Environment,
    actor: string,
    digest: string,
    action: 'request' | 'approve' | 'reject',
  ): Awaitable<{
    draft: EnvironmentPlatformDraft | null;
    digest: string | null;
    review: Record<string, unknown> | null;
  }>;
  promotePlatform(
    projectId: string,
    tenantId: string,
    target: Environment,
    source: Environment,
    sourceDigest: string,
    targetRevision: number,
    config: ConfigPair,
    actor: string,
  ): Awaitable<
    EnvironmentPlatformDraft & { source: Environment; sourceDigest: string; applied: boolean }
  >;
}
/** Keep all active domains on the same SQLite database until coordinated cutover. */
export function sqliteDraftRepository(store: ConsoleStore): DraftRepository {
  return {
    projects: () => store.projects(),
    project: (id) => store.project(id),
    addProject: (v) => store.addProject(v),
    renameProject: (...a) => store.renameProject(...a),
    tenant: (...a) => store.tenant(...a),
    addTenant: (...a) => store.addTenant(...a),
    renameTenant: (...a) => store.renameTenant(...a),
    saveTenant: (...a) => store.saveTenant(...a),
    setup: (...a) => store.setup(...a),
    environmentSetup: (...a) => store.environmentSetup(...a),
    saveSetup: (...a) => store.saveSetup(...a),
    saveEnvironmentSetup: (...a) => store.saveEnvironmentSetup(...a),
    environmentPlatform: (...a) => store.environmentPlatform(...a),
    platformPromotion: (...a) => store.platformPromotion(...a),
    saveEnvironmentPlatform: (...a) => store.saveEnvironmentPlatform(...a),
    platformReview: (...a) => store.platformReview(...a),
    reviewPlatform: (...a) => store.reviewPlatform(...a),
    promotePlatform: (...a) => store.promotePlatform(...a),
  };
}
