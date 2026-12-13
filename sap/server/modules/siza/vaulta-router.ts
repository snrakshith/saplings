import { Router } from 'express';
import { validName } from '../../../shared/validation.ts';
import { validFileName, validFolderId } from '../../../shared/vaulta.ts';
import { principal, requirePermission } from '../../identity/router.ts';
import { asyncRoute, HttpError } from '../../app/errors.ts';
import type { Repositories } from '../../db/contracts.ts';

export function vaultaRouter(repos: Repositories) {
  const router = Router();
  router.get('/', asyncRoute(async (req, res) => {
    const mode = req.query.mode ?? 'folder', parent = req.query.parentId ?? null, q = req.query.q ?? '';
    if (!validFolderId(parent) || (mode !== 'folder' && mode !== 'trash' && mode !== 'starred' && mode !== 'shared' && mode !== 'search') || typeof q !== 'string' || q.length > 120 || (mode === 'search' && !q.trim())) throw new HttpError(400, 'invalid_query');
    res.json({ items: await repos.vaulta.list(principal(res), parent, mode, q) });
  }));
  router.post('/', requirePermission('write'), asyncRoute(async (req, res) => {
    const { name, parentId = null, base64 } = req.body ?? {};
    if (!validFileName(name) || !validFolderId(parentId) || (base64 !== undefined && (typeof base64 !== 'string' || base64.length > 174764 || Buffer.from(base64, 'base64').toString('base64') !== base64 || Buffer.from(base64, 'base64').length > 131072))) throw new HttpError(400, 'invalid_file');
    const actor = principal(res);
    res.status(201).json(await repos.transaction(async () => { const item = await repos.vaulta.create(actor, name, parentId, base64); await repos.identity.record(actor, 'siza.vaulta.create', item.id); return item; }));
  }));
  router.get('/:id/download', asyncRoute(async (req, res) => {
    if (!validName(req.params.id)) throw new HttpError(400, 'invalid_id');
    res.json(await repos.vaulta.download(principal(res), req.params.id));
  }));
  router.post('/:id/mutate', requirePermission('write'), asyncRoute(async (req,res) => {
    const { action, revision, value } = req.body ?? {};
    if (!validName(req.params.id) || !Number.isSafeInteger(revision) || revision < 1 || !['rename','move','trash','restore','copy'].includes(action) || ((action === 'rename' || action === 'copy') && !validFileName(value)) || (action === 'move' && !validFolderId(value))) throw new HttpError(400, 'invalid_mutation');
    const actor = principal(res);
    res.json(await repos.transaction(async () => { const item = await repos.vaulta.mutate(actor, req.params.id, revision, action, value); await repos.identity.record(actor, 'siza.vaulta.' + action, item.id); return item; }));
  }));
  router.post('/:id/star', asyncRoute(async (req,res) => {
    if (!validName(req.params.id) || typeof req.body?.enabled !== 'boolean') throw new HttpError(400, 'invalid_star');
    const actor = principal(res);
    res.json(await repos.transaction(async () => { const result = await repos.vaulta.star(actor, req.params.id, req.body.enabled); await repos.identity.record(actor, 'siza.vaulta.star', req.params.id); return result; }));
  }));
  router.post('/:id/share', requirePermission('write'), asyncRoute(async (req,res) => {
    const actor = principal(res), { userId, enabled } = req.body ?? {};
    if (!validName(req.params.id) || !validName(userId) || typeof enabled !== 'boolean' || !(await repos.identity.members(actor.tenantId)).some(m => m.userId === userId && m.active)) throw new HttpError(400, 'invalid_share');
    res.json(await repos.transaction(async () => { const result = await repos.vaulta.share(actor, req.params.id, userId, enabled); await repos.identity.record(actor, 'siza.vaulta.share', req.params.id); return result; }));
  }));
  return router;
}
