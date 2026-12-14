import { Router, type Request } from 'express';
import { body, RequestError } from './auth.js';
import type { ActorContext } from '@saplings/sdk';
import type { createGovernedStorage, StorageUploadInput } from '@saplings/sdk/storage';

type Service = ReturnType<typeof createGovernedStorage>;
/** Trusted application composition only; never resolved from a request. */
export type GovernedStorageFactory = () => Promise<Service | undefined>;
type Actor = (req: Request, permission: string) => Promise<ActorContext>;
export function storageGovernanceRoutes(actor: Actor, service: GovernedStorageFactory): Router {
  const router = Router();
  router.post('/api/services/operations/storage-governance', async (req, res) => {
    const input = body(req);
    const actions = {
      'upload-request': 'storage:write',
      'upload-recover': 'storage:write',
      download: 'storage:read',
      metadata: 'storage:write',
      usage: 'storage:usage',
      'delete-propose': 'storage:delete:propose',
      'delete-review': 'storage:delete:approve',
      'delete-approve': 'storage:delete:approve',
      'delete-execute': 'storage:delete:execute',
      'delete-reconcile': 'storage:delete:execute',
    } as const;
    if (typeof input.action !== 'string' || !Object.hasOwn(actions, input.action))
      throw new RequestError('Invalid storage action.');
    const action = input.action as keyof typeof actions;
    const fields: Record<keyof typeof actions, readonly string[]> = {
      'upload-request': ['requestId', 'key', 'bytes', 'contentType'],
      'upload-recover': ['requestId'],
      download: ['key', 'version'],
      metadata: ['key', 'version', 'revision', 'metadata'],
      usage: ['domain'],
      'delete-propose': ['key', 'version', 'reason'],
      'delete-review': ['requestId'],
      'delete-approve': ['requestId', 'reviewDigest'],
      'delete-execute': ['requestId'],
      'delete-reconcile': ['requestId'],
    };
    if (
      Object.keys(input).length !== fields[action].length + 1 ||
      fields[action].some((field) => !Object.hasOwn(input, field))
    )
      throw new RequestError('Invalid storage request fields.');
    const ctx = await actor(req, actions[action]);
    const storage = await service();
    if (!storage) throw new RequestError('Governed storage is not configured.', 503);
    res.set('Cache-Control', 'no-store');
    const key = (field: string) => {
      const v = input[field];
      if (typeof v !== 'string') throw new RequestError('Invalid storage field.');
      return v;
    };
    try {
      switch (action) {
        case 'upload-request':
          if (typeof input.bytes !== 'number') throw new RequestError('Invalid upload size.');
          return res.json(
            await storage.requestUpload(ctx, {
              requestId: key('requestId'),
              key: key('key'),
              bytes: input.bytes,
              contentType: key('contentType'),
            } satisfies StorageUploadInput),
          );
        case 'upload-recover':
          return res.json(await storage.recoverUpload(ctx, key('requestId')));
        case 'download':
          return res.json(await storage.download(ctx, key('key'), key('version')));
        case 'metadata':
          if (typeof input.revision !== 'number') throw new RequestError('Invalid revision.');
          return res.json(
            await storage.editMetadata(ctx, {
              key: key('key'),
              version: key('version'),
              revision: input.revision,
              metadata: input.metadata,
            }),
          );
        case 'usage':
          return res.json(await storage.usage(ctx, key('domain')));
        case 'delete-propose':
          return res.json(
            await storage.proposeDelete(ctx, {
              key: key('key'),
              version: key('version'),
              reason: key('reason'),
            }),
          );
        case 'delete-review':
          return res.json(await storage.reviewDelete(ctx, key('requestId')));
        case 'delete-approve':
          return res.json(await storage.approveDelete(ctx, key('requestId'), key('reviewDigest')));
        case 'delete-execute':
          return res.json(await storage.executeDelete(ctx, key('requestId')));
        case 'delete-reconcile':
          return res.json(await storage.reconcileDelete(ctx, key('requestId')));
      }
    } catch (error) {
      if (error instanceof RequestError) throw error;
      if (
        error instanceof Error &&
        'statusCode' in error &&
        typeof error.statusCode === 'number' &&
        [400, 403, 404, 409, 413, 502, 503].includes(error.statusCode)
      ) {
        throw new RequestError(
          error.statusCode < 500
            ? 'Storage request denied, invalid or changed.'
            : 'Storage provider unavailable.',
          error.statusCode,
        );
      }
      throw new RequestError(
        'Storage operation could not be completed. Reconcile an existing request before retrying.',
        502,
      );
    }
  });
  return router;
}
