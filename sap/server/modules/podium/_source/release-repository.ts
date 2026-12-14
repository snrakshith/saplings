import type { ConsoleSoftwareRelease, ConsoleSoftwareReleaseEvent } from '@saplings/types/console';
type Awaitable<T> = T | Promise<T>;
export type ReleaseDraft = Pick<
  ConsoleSoftwareRelease,
  'name' | 'version' | 'owner' | 'profile' | 'digest' | 'fileCount'
>;
export type ArchivePreflight = {
  revision: number;
  allowed: boolean;
  applications: Record<string, unknown>[];
  components: Record<string, unknown>[];
  truncated: boolean;
};
export interface ReleaseRepository {
  list(
    project: string,
    after?: string,
  ): Awaitable<{ items: ConsoleSoftwareRelease[]; next: string | null }>;
  create(
    project: string,
    actor: string,
    draft: ReleaseDraft,
    plan?: unknown,
  ): Awaitable<ConsoleSoftwareRelease>;
  source(
    project: string,
    id: string,
  ): Awaitable<{ release: ConsoleSoftwareRelease; plan: unknown }>;
  history(
    project: string,
    id: string,
    after?: number,
  ): Awaitable<{ items: ConsoleSoftwareReleaseEvent[]; next: number | null }>;
  archivePreflight(project: string, id: string): Awaitable<ArchivePreflight>;
  transition(
    project: string,
    id: string,
    actor: string,
    revision: number,
    action: 'publish' | 'archive',
  ): Awaitable<ConsoleSoftwareRelease>;
}
