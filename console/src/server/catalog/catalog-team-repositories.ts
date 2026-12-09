import type { CatalogComponentStore } from './catalog-components.js';
import type { DeveloperTeams } from '../teams/developer-teams.js';
import type { DraftRepository } from '../draft-repository.js';
import type { ManagedGrantRepository } from '../governance/managed-grant-repository.js';
import type { AuditRepository } from '../audit-repository.js';

type AwaitableMethods<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => infer R
    ? (...args: A) => Awaited<R> | Promise<Awaited<R>>
    : never;
};
export type CatalogRepository = AwaitableMethods<
  Pick<
    CatalogComponentStore,
    | 'get'
    | 'create'
    | 'list'
    | 'dependencies'
    | 'setDependencies'
    | 'repositoryEvidence'
    | 'refreshRepositoryEvidence'
    | 'archive'
  >
>;
export type TeamRepository = AwaitableMethods<
  Pick<
    DeveloperTeams,
    | 'list'
    | 'create'
    | 'rename'
    | 'detail'
    | 'accessReview'
    | 'invite'
    | 'decideInvite'
    | 'revokeInvite'
    | 'remove'
    | 'requestTransfer'
    | 'approveTransfer'
    | 'createRole'
    | 'previewRole'
    | 'updateRole'
    | 'archiveRole'
    | 'assign'
  >
>;
export type TeamRouteRepositories = Pick<DraftRepository, 'project'> & {
  developerTeams: TeamRepository;
  managedGrants: Pick<ManagedGrantRepository, 'list'>;
};
export type CatalogRouteRepositories = Pick<DraftRepository, 'project'> & {
  catalogComponents: CatalogRepository;
  developerTeams: Pick<TeamRepository, 'detail'>;
  appendConsoleAudit: AuditRepository['appendConsoleAudit'];
};
