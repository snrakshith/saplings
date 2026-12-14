import { Router } from 'express';
import { validName } from '../../../shared/validation.ts';
import { MAX_VAULTA_FILE } from './vaulta.ts';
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
  router.post('/objects/migrate-inline',requirePermission('members'),asyncRoute(async(req,res)=>{
    const limit=req.body?.limit??5;if(!Number.isSafeInteger(limit)||limit<1||limit>5)throw new HttpError(400,'invalid_migration_limit');const actor=principal(res);
    res.json(await repos.transaction(async()=>{const result=await repos.vaulta.migrateInline(actor,limit);await repos.identity.record(actor,'siza.vaulta.migrate_inline',String(result.migrated));return result;}));
  }));
  router.get('/replica',requirePermission('members'),asyncRoute(async(_req,res)=>res.json(await repos.vaulta.replica.status(principal(res)))));
  router.post('/replica/tick',requirePermission('members'),asyncRoute(async(req,res)=>{const fail=req.body?.fail??false;if(typeof fail!=='boolean')throw new HttpError(400,'invalid_simulation');const actor=principal(res);res.json(await repos.transaction(async()=>{await repos.vaulta.fence(actor.tenantId);return repos.vaulta.replica.process(actor,repos.vaulta.objects,fail);}));}));
  router.post('/replica/:id/stage',requirePermission('members'),asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);res.json(await repos.transaction(()=>repos.vaulta.stageReplica(actor,req.params.id)));}));
  router.post('/replica/:id/retry',requirePermission('members'),asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);res.json(await repos.transaction(()=>repos.vaulta.replica.retry(actor,req.params.id)));}));
  router.get('/replica/:id/verify',requirePermission('members'),asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.json(await repos.vaulta.replica.verify(principal(res),repos.vaulta.objects,req.params.id));}));
  router.get('/usage',asyncRoute(async(_req,res)=>res.json(await repos.vaulta.usage(principal(res).tenantId))));
  router.post('/uploads',requirePermission('write'),asyncRoute(async(req,res)=>{
    const {name,parentId=null,size,expectedSha256}=req.body??{};
    if(!validFileName(name)||!validFolderId(parentId)||!Number.isSafeInteger(size)||size<1||size>MAX_VAULTA_FILE||expectedSha256!==undefined&&(typeof expectedSha256!=='string'||!/^[a-f0-9]{64}$/.test(expectedSha256)))throw new HttpError(400,'invalid_upload');
    const actor=principal(res);res.status(201).json(await repos.transaction(()=>repos.vaulta.beginUpload(actor,name,parentId,size,expectedSha256)));
  }));
  router.get('/uploads/:id',requirePermission('write'),asyncRoute(async(req,res)=>{if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.json(await repos.vaulta.uploadStatus(principal(res),req.params.id));}));
  router.post('/uploads/:id/chunk',requirePermission('write'),asyncRoute(async(req,res)=>{
    const {offset,base64}=req.body??{};
    if(!validName(req.params.id)||!Number.isSafeInteger(offset)||offset<0||typeof base64!=='string'||base64.length>174764)throw new HttpError(400,'invalid_chunk');
    const actor=principal(res);res.json(await repos.transaction(()=>repos.vaulta.chunk(actor,req.params.id,offset,base64)));
  }));
  router.post('/uploads/:id/finish',requirePermission('write'),asyncRoute(async(req,res)=>{
    if(!validName(req.params.id))throw new HttpError(400,'invalid_id');const actor=principal(res);
    res.status(201).json(await repos.transaction(async()=>{const file=await repos.vaulta.finishUpload(actor,req.params.id);await repos.identity.record(actor,'siza.vaulta.upload',file.id);return file;}));
  }));
  router.post('/uploads/:id/abort',requirePermission('write'),asyncRoute(async(req,res)=>{
    if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.json(await repos.transaction(()=>repos.vaulta.abortUpload(principal(res),req.params.id)));
  }));
  router.post('/trash/empty',requirePermission('write'),asyncRoute(async(req,res)=>{if(req.body?.confirm!=='EMPTY_TRASH'||typeof req.body?.expiredOnly!=='boolean')throw new HttpError(400,'confirmation_required');const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.vaulta.emptyTrash(actor,req.body.expiredOnly);await repos.identity.record(actor,'siza.vaulta.empty_trash',actor.userId);return result;}));}));
  router.post('/:id/purge',requirePermission('write'),asyncRoute(async(req,res)=>{
    const revision=req.body?.revision;if(!validName(req.params.id)||!Number.isSafeInteger(revision)||revision<1||req.body?.confirm!==req.params.id)throw new HttpError(400,'confirmation_required');
    const actor=principal(res);res.json(await repos.transaction(async()=>{const result=await repos.vaulta.purge(actor,req.params.id,revision);await repos.identity.record(actor,'siza.vaulta.purge',req.params.id);return result;}));
  }));
  router.get('/:id/public-shares',requirePermission('write'),asyncRoute(async(req,res)=>{
    if(!validName(req.params.id))throw new HttpError(400,'invalid_id');res.json({items:await repos.vaulta.listShares(principal(res),req.params.id)});
  }));
  router.post('/:id/public-shares',requirePermission('write'),asyncRoute(async(req,res)=>{
    const hours=req.body?.hours;if(!validName(req.params.id)||!Number.isInteger(hours)||hours<1||hours>168)throw new HttpError(400,'invalid_expiry');
    const actor=principal(res);res.status(201).json(await repos.transaction(async()=>{const result=await repos.vaulta.issueShare(actor,req.params.id,hours);await repos.identity.record(actor,'siza.vaulta.public_share',result.id);return result;}));
  }));
  router.post('/:id/public-shares/:share/revoke',requirePermission('write'),asyncRoute(async(req,res)=>{
    if(!validName(req.params.id)||!validName(req.params.share))throw new HttpError(400,'invalid_id');const actor=principal(res);
    res.json(await repos.transaction(async()=>{const result=await repos.vaulta.revokeShare(actor,req.params.id,req.params.share);await repos.identity.record(actor,'siza.vaulta.public_revoke',req.params.share);return result;}));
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
    const actor = principal(res), { userId, enabled,expiresAt=null,permission='read' } = req.body ?? {};
    if(!['read','write'].includes(permission)||expiresAt!==null&&typeof expiresAt!=='string')throw new HttpError(400,'invalid_expiry');
    if (!validName(req.params.id) || !validName(userId) || typeof enabled !== 'boolean' || !(await repos.identity.members(actor.tenantId)).some(m => m.userId === userId && m.active)) throw new HttpError(400, 'invalid_share');
    res.json(await repos.transaction(async () => { const result = await repos.vaulta.share(actor, req.params.id, userId, enabled,expiresAt,permission); await repos.identity.record(actor, 'siza.vaulta.share', req.params.id); return result; }));
  }));
  return router;
}
