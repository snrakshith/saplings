import { Router } from 'express';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';

export function developerTeamRoutes(store: ConsoleStore) {
  const router = Router();
  const base = '/projects/:projectId/developer-teams';
  router.get(base, (req, res) => {
    const project = store.project(req.params.projectId);
    res.json(store.developerTeams.list(project.id, currentOperator(res), req.query.after));
  });
  router.post(base, (req, res) => {
    const project = store.project(req.params.projectId);
    const data = object(req.body);
    if (Object.keys(data).length !== 2) throw new InputError('Invalid team request.');
    res.status(201).json(store.developerTeams.create(project.id, currentOperator(res), { id: data.id, name: data.name }));
  });
  router.get(base + '/:teamId', (req, res) => {
    const { projectId, teamId } = req.params;
    if (typeof projectId !== 'string' || typeof teamId !== 'string') throw new InputError('Invalid team scope.');
    res.json(store.developerTeams.detail(store.project(projectId).id, teamId, currentOperator(res)));
  });
  router.post(base + '/:teamId/:action', (req, res) => {
    const { projectId, teamId, action } = req.params;
    if (typeof projectId !== 'string' || typeof teamId !== 'string') throw new InputError('Invalid team scope.');
    const project = store.project(projectId).id, actor = currentOperator(res), teams = store.developerTeams;
    const data = object(req.body);
    const exact = (...fields: string[]) => {
      if (Object.keys(data).length !== fields.length || fields.some((field) => !Object.hasOwn(data, field)))
        throw new InputError('Invalid team operation input.');
    };
    const roleId = () => {
      if (typeof data.roleId !== 'string') throw new InputError('Invalid role key.');
      return data.roleId;
    };
    switch (action) {
      case 'invite':
        exact('recipient', 'ttlHours');
        res.status(201).json(teams.invite(project, teamId, actor, data.recipient, data.ttlHours)); return;
      case 'invite-decision':
        exact('invitationId', 'token', 'decision');
        res.json(teams.decideInvite(project, teamId, actor, data.invitationId, data.token, data.decision)); return;
      case 'invite-revoke':
        exact('invitationId');
        res.json(teams.revokeInvite(project, teamId, actor, data.invitationId)); return;
      case 'member-remove':
        exact('principal', 'revision');
        res.json(teams.remove(project, teamId, actor, data.principal, data.revision)); return;
      case 'transfer-request':
        exact('principal', 'revision');
        res.status(201).json(teams.requestTransfer(project, teamId, actor, data.principal, data.revision)); return;
      case 'transfer-approve':
        exact('transferId', 'revision');
        res.json(teams.approveTransfer(project, teamId, actor, data.transferId, data.revision)); return;
      case 'role-create':
        exact('roleId', 'name', 'rules');
        res.status(201).json(teams.createRole(project, teamId, actor, data.roleId, data.name, data.rules)); return;
      case 'role-preview':
        exact('roleId', 'revision', 'rules');
        res.json(teams.previewRole(project, teamId, actor, roleId(), data.revision, data.rules)); return;
      case 'role-update':
        exact('roleId', 'revision', 'rules', 'reviewDigest');
        res.json(teams.updateRole(project, teamId, actor, roleId(), data.revision, data.rules, data.reviewDigest)); return;
      case 'role-archive':
        exact('roleId', 'revision');
        res.json(teams.archiveRole(project, teamId, actor, roleId(), data.revision)); return;
      case 'role-assign':
        exact('principal', 'roleId', 'revision');
        res.json(teams.assign(project, teamId, actor, data.principal, data.roleId, data.revision)); return;
      default: throw new InputError('Unknown team operation.', 404);
    }
  });
  return router;
}
