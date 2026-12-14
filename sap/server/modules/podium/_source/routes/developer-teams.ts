import { Router } from 'express';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { TeamRouteRepositories } from '../catalog/catalog-team-repositories.js';
import { trackRequest } from '../hosting-security.js';

type PublicGrant = {
  id: string;
  role: string;
  projects: readonly string[];
  environments?: readonly string[];
};
export function developerTeamRoutes(
  store: TeamRouteRepositories,
  configured: () => PublicGrant[] = () => [],
) {
  const router = Router();
  const base = '/projects/:projectId/developer-teams';
  router.get(base, async (req, res) =>
    trackRequest(req, async () => {
      const project = await store.project(req.params.projectId);
      res.json(await store.developerTeams.list(project.id, currentOperator(res), req.query.after));
    }),
  );
  router.post(base, async (req, res) =>
    trackRequest(req, async () => {
      const project = await store.project(req.params.projectId);
      const data = object(req.body);
      if (Object.keys(data).length !== 2) throw new InputError('Invalid team request.');
      res.status(201).json(
        await store.developerTeams.create(project.id, currentOperator(res), {
          id: data.id,
          name: data.name,
        }),
      );
    }),
  );
  router.get(base + '/:teamId', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, teamId } = req.params;
      if (typeof projectId !== 'string' || typeof teamId !== 'string')
        throw new InputError('Invalid team scope.');
      res.json(
        await store.developerTeams.detail(
          (await store.project(projectId)).id,
          teamId,
          currentOperator(res),
        ),
      );
    }),
  );
  router.get(base + '/:teamId/access-review', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, teamId } = req.params;
      if (typeof projectId !== 'string' || typeof teamId !== 'string')
        throw new InputError('Invalid team scope.');
      const actor = currentOperator(res),
        project = (await store.project(projectId)).id,
        raw = req.query.after ?? '0';
      if (typeof raw !== 'string' || !/^(0|[1-9][0-9]{0,14})$/.test(raw))
        throw new InputError('Invalid access review cursor.');
      const review = await store.developerTeams.accessReview(project, teamId, actor, Number(raw));
      const principals = new Set(review.members.map((m) => String(m.principal)));
      // Managed grant evidence is restricted to team principals and requested project, never credential digests.
      const grants = (await store.managedGrants.list())
        .filter((g) => principals.has('managed:' + g.id) && g.projects.includes(project))
        .map((g) => ({
          id: 'managed:' + g.id,
          role: g.role,
          project,
          environments: g.environments,
          expiresAt: g.expiresAt,
          revokedAt: g.revokedAt,
        }));
      const configuredGrants = configured()
        .filter((g) => principals.has(g.id) && (g.role === 'admin' || g.projects.includes(project)))
        .map((g) => ({ id: g.id, role: g.role, project, environments: g.environments ?? null }));
      res.json({
        ...review,
        managedGrants: grants,
        configuredGrants,
        grantCoverage:
          'Console configured and managed grants for scoped team principals; external identity-provider group membership is not queried',
      });
    }),
  );
  router.post(base + '/:teamId/:action', async (req, res) =>
    trackRequest(req, async () => {
      const { projectId, teamId, action } = req.params;
      if (typeof projectId !== 'string' || typeof teamId !== 'string')
        throw new InputError('Invalid team scope.');
      const project = (await store.project(projectId)).id,
        actor = currentOperator(res),
        teams = store.developerTeams;
      const data = object(req.body);
      const exact = (...fields: string[]) => {
        if (
          Object.keys(data).length !== fields.length ||
          fields.some((field) => !Object.hasOwn(data, field))
        )
          throw new InputError('Invalid team operation input.');
      };
      const roleId = () => {
        if (typeof data.roleId !== 'string') throw new InputError('Invalid role key.');
        return data.roleId;
      };
      switch (action) {
        case 'rename':
          exact('name', 'revision');
          res.json(await teams.rename(project, teamId, actor, data.name, data.revision));
          return;
        case 'invite':
          exact('recipient', 'ttlHours');
          res
            .status(201)
            .json(await teams.invite(project, teamId, actor, data.recipient, data.ttlHours));
          return;
        case 'invite-decision':
          exact('invitationId', 'token', 'decision');
          res.json(
            await teams.decideInvite(
              project,
              teamId,
              actor,
              data.invitationId,
              data.token,
              data.decision,
            ),
          );
          return;
        case 'invite-revoke':
          exact('invitationId');
          res.json(await teams.revokeInvite(project, teamId, actor, data.invitationId));
          return;
        case 'member-remove':
          exact('principal', 'revision');
          res.json(await teams.remove(project, teamId, actor, data.principal, data.revision));
          return;
        case 'transfer-request':
          exact('principal', 'revision');
          res
            .status(201)
            .json(
              await teams.requestTransfer(project, teamId, actor, data.principal, data.revision),
            );
          return;
        case 'transfer-approve':
          exact('transferId', 'revision');
          res.json(
            await teams.approveTransfer(project, teamId, actor, data.transferId, data.revision),
          );
          return;
        case 'role-create':
          exact('roleId', 'name', 'rules');
          res
            .status(201)
            .json(
              await teams.createRole(project, teamId, actor, data.roleId, data.name, data.rules),
            );
          return;
        case 'role-preview':
          exact('roleId', 'revision', 'rules');
          res.json(
            await teams.previewRole(project, teamId, actor, roleId(), data.revision, data.rules),
          );
          return;
        case 'role-update':
          exact('roleId', 'revision', 'rules', 'reviewDigest');
          res.json(
            await teams.updateRole(
              project,
              teamId,
              actor,
              roleId(),
              data.revision,
              data.rules,
              data.reviewDigest,
            ),
          );
          return;
        case 'role-archive':
          exact('roleId', 'revision');
          res.json(await teams.archiveRole(project, teamId, actor, roleId(), data.revision));
          return;
        case 'role-assign':
          exact('principal', 'roleId', 'revision');
          res.json(
            await teams.assign(project, teamId, actor, data.principal, data.roleId, data.revision),
          );
          return;
        default:
          throw new InputError('Unknown team operation.', 404);
      }
    }),
  );
  return router;
}
