import { Router } from 'express';
import { deploymentKey, type DeploymentTarget } from '@saplings/infra';
import { trackRequest } from '../hosting-security.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';
import { InputError, object } from '../input.js';
import type { ConsoleStore } from '../store.js';
import type { GovernanceHost } from '../infrastructure/infrastructure-governance.js';

export function infrastructureGovernanceRoutes(store: ConsoleStore, host?: GovernanceHost) {
  const router = Router(),
    base = '/projects/:project/infrastructure/:environment/:namespace/:name/governance';
  router.get(base, (req, res) => {
    const target = req.params as unknown as DeploymentTarget;
    try {
      deploymentKey(target);
      store.project(target.project);
    } catch {
      throw new InputError('Invalid target.', 404);
    }
    const actor = currentOperator(res);
    if (
      !environmentAllowed(actor, target.environment) ||
      (actor.role !== 'admin' && !actor.projects.includes(target.project))
    )
      throw new InputError('Forbidden.', 403);
    let binding: ReturnType<GovernanceHost['binding']> | null = null;
    try {
      binding = host?.binding(target) ?? null;
    } catch {
      /* target not configured */
    }
    res.json({
      binding,
      plans: store.infrastructureGovernance.plans(target),
      references: store.infrastructureGovernance.references(target),
    });
  });
  router.post(base, async (req, res) =>
    trackRequest(req, async () => {
      const target = req.params as unknown as DeploymentTarget,
        actor = currentOperator(res),
        body = object(req.body);
      try {
        deploymentKey(target);
        store.project(target.project);
      } catch {
        throw new InputError('Invalid target.', 404);
      }
      if (
        !environmentAllowed(actor, target.environment) ||
        (actor.role !== 'admin' && !actor.projects.includes(target.project)) ||
        actor.id.startsWith('emergency:')
      )
        throw new InputError('Forbidden.', 403);
      const { action, ...input } = body;
      const propose = ['plan', 'reference-propose'].includes(String(action));
      if (actor.role !== 'admin' && actor.role !== (propose ? 'editor' : 'operator'))
        throw new InputError('Forbidden.', 403);
      if (!host) throw new InputError('Infrastructure governance host not configured.', 503);
      const state = store.infrastructureGovernance;
      try {
        const { workspace } = host.binding(target);
        if (action === 'reference-propose') {
          res.status(201).json(state.proposeReference(target, actor.id, input));
          return;
        }
        if (action === 'reference-approve') {
          res.json(state.approveReference(target, actor.id, input));
          return;
        }
        if (action === 'plan' && !Object.keys(input).length) {
          state.assertCanPlan(target);
          res
            .status(201)
            .json(state.createPlan(target, actor.id, workspace, await host.plan(target)));
          return;
        }
        const { id, revision, digest } = input;
        if (
          typeof id !== 'string' ||
          typeof revision !== 'number' ||
          !Number.isSafeInteger(revision) ||
          typeof digest !== 'string' ||
          Object.keys(input).length !== 3
        )
          throw Error('Invalid plan request');
        if (action === 'plan-approve') {
          res.json(
            state.transitionPlan(target, id, revision, digest, actor.id, workspace, 'approve'),
          );
          return;
        }
        if (action === 'plan-execute') {
          const claimed = state.transitionPlan(
            target,
            id,
            revision,
            digest,
            actor.id,
            workspace,
            'claim',
          );
          try {
            await host.apply(target, digest, id);
          } catch {
            state.transitionPlan(
              target,
              id,
              claimed.revision,
              digest,
              actor.id,
              workspace,
              'uncertain',
            );
            throw new InputError(
              'Apply outcome uncertain; reconcile with host before creating another plan.',
              502,
            );
          }
          res.json(
            state.transitionPlan(
              target,
              id,
              claimed.revision,
              digest,
              actor.id,
              workspace,
              'applied',
            ),
          );
          return;
        }
        throw new InputError('Unknown governance action.', 404);
      } catch (e) {
        if (e instanceof InputError) throw e;
        throw new InputError('Governance request denied, stale or unavailable.', 409);
      }
    }),
  );
  return router;
}
