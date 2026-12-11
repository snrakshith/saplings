import {
  deploymentHistory,
  remediationPreview,
  rollbackVerification,
  type createKubernetesDiagnostics,
} from '../infrastructure/infrastructure-batch8.js';
import {
  artifactInput,
  workloadDigest,
  type GovernanceHost,
} from '../infrastructure/infrastructure-governance.js';
import {
  deployedArtifact,
  recoveryArtifact,
  verifiedRollbackLineage,
  assertRecoveryLineage,
} from '../infrastructure/infrastructure-lineage.js';
import { trackRequest } from '../hosting-security.js';
import { Router } from 'express';
import {
  createDeploymentController,
  deploymentKey,
  validateWorkload,
  type DeploymentProvider,
  type DeploymentTarget,
  type createInfisicalStatusReader,
} from '@saplings/infra';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';
import type { ConsoleStore } from '../store.js';

export interface InfrastructureWriter {
  id: string;
  fence(target: DeploymentTarget, operationId: string, workerId?: string): Promise<boolean>;
}
export function infrastructureRoutes(
  store: ConsoleStore,
  provider?: DeploymentProvider,
  writer?: InfrastructureWriter,
  infisicalStatus?: ReturnType<typeof createInfisicalStatusReader>,
  governance?: GovernanceHost,
  diagnostics?: ReturnType<typeof createKubernetesDiagnostics>,
) {
  const router = Router();
  const base = '/projects/:project/infrastructure/:environment/:namespace/:name';

  function targetFrom(params: Record<string, unknown>): DeploymentTarget {
    const target = {
      project: params.project,
      environment: params.environment,
      namespace: params.namespace,
      name: params.name,
    } as DeploymentTarget;
    try {
      deploymentKey(target);
    } catch {
      throw new InputError('Invalid infrastructure target.');
    }
    store.project(target.project);
    return target;
  }

  router.get(base, async (req, res) =>
    trackRequest(req, async () => {
      const target = targetFrom(req.params);
      const grant = currentOperator(res);
      if (!environmentAllowed(grant, target.environment)) throw new InputError('Forbidden.', 403);
      if (grant.role !== 'admin' && !grant.projects.includes(target.project))
        throw new InputError('Forbidden.', 403);
      if (req.query.view !== undefined) {
        const { view, cursor, limit, revision, expectedImage } = req.query;
        const allowed =
          view === 'history'
            ? ['view', 'cursor', 'limit']
            : view === 'remediation'
              ? ['view', 'revision']
              : view === 'rollback'
                ? ['view', 'expectedImage']
                : ['view'];
        if (Object.keys(req.query).some((key) => !allowed.includes(key)))
          throw new InputError('Invalid diagnostics query.');
        const positive = (value: unknown) => {
          if (
            typeof value !== 'string' ||
            !/^[1-9][0-9]{0,15}$/.test(value) ||
            !Number.isSafeInteger(Number(value))
          )
            throw new InputError('Invalid diagnostics number.');
          return Number(value);
        };
        if (view === 'history') {
          if (cursor !== undefined && typeof cursor !== 'string')
            throw new InputError('Invalid cursor.');
          const size = limit === undefined ? 50 : positive(limit);
          if (size > 100) throw new InputError('Invalid page size.');
          try {
            res.json(deploymentHistory(store.infrastructure.history, target, size, cursor));
          } catch {
            throw new InputError('Invalid history cursor or unavailable history.', 409);
          }
          return;
        }
        if (view === 'health' || view === 'namespaces') {
          if (!diagnostics) throw new InputError('Diagnostics not configured.', 503);
          try {
            res.json(await diagnostics[view](target));
          } catch {
            throw new InputError('Diagnostics unavailable.', 409);
          }
          return;
        }
        if (view !== 'remediation' && view !== 'rollback')
          throw new InputError('Unknown diagnostics view.', 404);
        if (!provider) throw new InputError('Infrastructure provider not configured.', 503);
        const controller = createDeploymentController(store.infrastructure, provider, () => true);
        try {
          if (view === 'remediation') {
            const { plan: _plan, ...result } = await remediationPreview(
              controller,
              grant,
              target,
              positive(revision),
              diagnostics?.diff,
            );
            res.json(result);
          } else {
            if (typeof expectedImage !== 'string' || expectedImage.length > 512)
              throw new InputError('Invalid expected image.');
            const result = await rollbackVerification(
              controller,
              grant,
              target,
              expectedImage,
              diagnostics?.health,
            );
            const current = await store.infrastructure.get(deploymentKey(target));
            const resolved =
              current && current.revision === result.revision
                ? deployedArtifact(
                    store.infrastructure,
                    store.infrastructureGovernance,
                    target,
                    current,
                  )
                : undefined;
            const lineage = resolved?.link.lineage;
            // For governed deployments a successful health check is not proof of a rollback.
            const lineageVerified = Boolean(
              governance &&
              current &&
              current.revision === result.revision &&
              current.workload.image === expectedImage &&
              verifiedRollbackLineage(
                store.infrastructure,
                store.infrastructureGovernance,
                target,
                current,
                governance.binding(target).workspace,
              ),
            );
            res.json({
              ...result,
              lineage: lineage ?? null,
              lineageVerified,
              verified:
                result.verified && result.healthVerified && (!governance || lineageVerified),
            });
          }
        } catch (error) {
          if (error instanceof InputError) throw error;
          throw new InputError('Diagnostics unavailable or stale.', 409);
        }
        return;
      }
      const record = await store.infrastructure.get(deploymentKey(target));
      const secretSync = infisicalStatus ? await infisicalStatus(target) : { configured: false };
      const canFence = Boolean(
        writer &&
        record?.status === 'applying' &&
        record.operationId &&
        (await writer.fence(target, record.operationId, record.workerId)),
      );
      const lastDriftObservation = store.drift.latest(target);
      if (!record || !provider) {
        res.json({
          configured: Boolean(provider),
          record: record ?? null,
          lastDriftObservation,
          secretSync,
        });
        return;
      }
      const controller = createDeploymentController(store.infrastructure, provider, () => true);
      try {
        res.json({
          configured: true,
          canFence,
          ...(await controller.inspect(grant, target)),
          lastDriftObservation,
          secretSync,
        });
      } catch {
        res.json({
          configured: true,
          record,
          canFence,
          observationUnavailable: true,
          lastDriftObservation,
          secretSync,
        });
      }
    }),
  );

  router.post(base + '/:action', async (req, res) =>
    trackRequest(req, async () => {
      const target = targetFrom(req.params);
      const grant = currentOperator(res);
      if (!provider) throw new InputError('Infrastructure execution is not configured.', 503);
      if (!environmentAllowed(grant, target.environment)) throw new InputError('Forbidden.', 403);
      const action = req.params.action;
      if (typeof action !== 'string') throw new InputError('Invalid infrastructure action.');
      const body = object(req.body);
      const controllerFor = (
        repository: typeof store.infrastructure | import('@saplings/infra').DeploymentStore,
      ) =>
        createDeploymentController(
          repository,
          provider,
          (actor, intent) => {
            if (actor.id !== grant.id) return false;
            if (grant.role === 'admin') return true;
            if (!grant.projects.includes(target.project)) return false;
            if (intent === 'inspect') return true;
            if (intent === 'propose') return grant.role === 'editor';
            if (intent === 'recover' && action === 'rollback') return grant.role === 'editor';
            return grant.role === 'operator' && ['approve', 'execute', 'recover'].includes(intent);
          },
          writer?.fence,
        );
      const controller = controllerFor(store.infrastructure);
      if (action === 'propose') {
        try {
          const workload = validateWorkload(body.workload);
          controller.preview(target, workload);
          await provider.validate(target, workload);
          const artifact = governance ? artifactInput(body.artifact) : undefined;
          if (governance && artifact) {
            const source = store.softwareReleases.source(
              target.project,
              artifact.releaseId,
            ).release;
            if (
              source.status !== 'published' ||
              source.digest !== artifact.sourceDigest ||
              workload.image !== artifact.image
            )
              throw Error('Release artifact mismatch');
            await governance.preflight(target, workload, artifact);
          }
          const proposalController =
            governance && artifact
              ? controllerFor(
                  store.infrastructure.withProposalLink((key, next) => {
                    // Same SQLite transaction as CAS and append-only history. No provider await inside it.
                    if (
                      key !== deploymentKey(target) ||
                      next.requestedBy !== grant.id ||
                      workloadDigest(next.workload) !== workloadDigest(workload)
                    )
                      throw Error('Proposal linkage mismatch');
                    const source = store.softwareReleases.source(
                      target.project,
                      artifact.releaseId,
                    ).release;
                    if (
                      source.status !== 'published' ||
                      source.digest !== artifact.sourceDigest ||
                      next.workload.image !== artifact.image
                    )
                      throw Error('Release artifact changed');
                    store.infrastructureGovernance.link(target, next.revision, {
                      artifact,
                      workloadDigest: workloadDigest(next.workload),
                      actor: grant.id,
                      workspace: governance.binding(target).workspace,
                    });
                  }),
                )
              : controller;
          const proposed = await proposalController.propose(grant, target, workload);
          res.status(201).json(proposed);
        } catch {
          throw new InputError('Invalid or conflicting infrastructure proposal.', 409);
        }
        return;
      }
      const revision = body.revision;
      if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1)
        throw new InputError('A current deployment revision is required.');
      const handlers = {
        approve: controller.approve,
        execute: (actor: typeof grant, scope: DeploymentTarget, rev: number) =>
          controller.execute(actor, scope, rev, writer?.id),
        'recover-interrupted': controller.recoverInterrupted,
        cancel: controller.cancel,
        reconcile: controller.reconcile,
        rollback: controller.proposeRollback,
        remediate: controller.proposeRemediation,
        'recover-previous': controller.recoverPrevious,
      };
      if (!Object.hasOwn(handlers, action))
        throw new InputError('Unknown infrastructure action.', 404);
      try {
        if (governance && (action === 'rollback' || action === 'remediate')) {
          const key = deploymentKey(target),
            current = await store.infrastructure.get(key);
          if (!current || current.revision !== revision) throw Error('Stale recovery proposal');
          const recovery = recoveryArtifact(
            store.infrastructure,
            store.infrastructureGovernance,
            target,
            current,
            action,
          );
          const workspace = governance.binding(target).workspace;
          if (recovery.workspace !== workspace) throw Error('Historical binding changed');
          const desired = action === 'rollback' ? current.previousDeployed : current.workload;
          if (!desired) throw Error('No recovery workload');
          const checkSource = () => {
            const source = store.softwareReleases.source(
              target.project,
              recovery.artifact.releaseId,
            ).release;
            if (source.status !== 'published' || source.digest !== recovery.artifact.sourceDigest)
              throw Error('Historical release unavailable');
          };
          checkSource();
          await governance.preflight(target, desired, recovery.artifact);
          const recoveryController = controllerFor(
            store.infrastructure.withProposalLink((savedKey, next) => {
              if (
                savedKey !== key ||
                next.revision !== revision + 1 ||
                next.requestedBy !== grant.id ||
                next.bindingIdentity !== current.bindingIdentity ||
                workloadDigest(next.workload) !== recovery.workloadDigest
              )
                throw Error('Recovery linkage changed');
              checkSource();
              store.infrastructureGovernance.link(target, next.revision, {
                ...recovery,
                actor: grant.id,
              });
            }),
          );
          res.json(
            await (
              action === 'rollback'
                ? recoveryController.proposeRollback
                : recoveryController.proposeRemediation
            )(grant, target, revision),
          );
          return;
        }
        if (governance && ['approve', 'execute'].includes(action)) {
          const current = await store.infrastructure.get(deploymentKey(target));
          if (!current || current.revision !== revision) throw Error('Stale deployment');
          const proposalRevision = action === 'approve' ? revision : revision - 1;
          const link = store.infrastructureGovernance.linked(target, proposalRevision);
          if (
            !link ||
            link.actor !== current.requestedBy ||
            link.workloadDigest !== workloadDigest(current.workload) ||
            link.workspace !== governance.binding(target).workspace
          )
            throw Error('Missing immutable release linkage');
          assertRecoveryLineage(
            store.infrastructure,
            store.infrastructureGovernance,
            target,
            proposalRevision,
          );
          const source = store.softwareReleases.source(
            target.project,
            link.artifact.releaseId,
          ).release;
          if (source.status !== 'published' || source.digest !== link.artifact.sourceDigest)
            throw Error('Release changed');
          await governance.preflight(target, current.workload, link.artifact);
        }
        res.json(await handlers[action as keyof typeof handlers](grant, target, revision));
      } catch {
        throw new InputError('Infrastructure action denied, stale or unavailable.', 409);
      }
    }),
  );
  return router;
}
