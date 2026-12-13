import { randomUUID } from 'node:crypto';
import type { Collection, Db, Filter } from 'mongodb';
import type { Principal } from '../../../shared/identity.ts';
import type { VaultaItem } from '../../../shared/vaulta.ts';
import { transactionOptions } from '../../db/transaction.ts';
import { HttpError } from '../../app/errors.ts';

interface Stored extends Omit<VaultaItem, 'starred'> { tenantId: string; base64?: string; starredBy: string[]; sharedWith: string[] }
const admin = (actor: Principal) => actor.role === 'owner' || actor.role === 'admin';
export class VaultaRepository {
  readonly items: Collection<Stored>;
  constructor(db: Db) { this.items = db.collection<Stored>('sap_vaulta_items'); }
  async initialize() {
    await Promise.all([
      this.items.createIndex({ tenantId: 1, id: 1 }, { unique: true }),
      this.items.createIndex({ tenantId: 1, ownerId: 1, parentId: 1, name: 1 }, { unique: true, partialFilterExpression: { trashed: false } }),
      this.items.createIndex({ tenantId: 1, parentId: 1, trashed: 1 }),
      this.items.createIndex({ tenantId: 1, sharedWith: 1, trashed: 1 }),
    ]);
  }
  visible(actor: Principal): Filter<Stored> {
    return { tenantId: actor.tenantId, ...(admin(actor) ? {} : { $or: [{ ownerId: actor.userId }, { sharedWith: actor.userId }] }) };
  }
  owned(actor: Principal): Filter<Stored> {
    return { tenantId: actor.tenantId, ...(admin(actor) ? {} : { ownerId: actor.userId }) };
  }
  view(actor: Principal, row: Stored): VaultaItem {
    const { id, kind, name, parentId, ownerId, size, trashed, revision, updatedAt } = row;
    return { id, kind, name, parentId, ownerId, size, trashed, revision, updatedAt, starred: row.starredBy.includes(actor.userId) };
  }
  async parent(actor: Principal, parentId: string | null, ownerId: string) {
    if (parentId === null) return;
    const folder = await this.items.findOne({ tenantId: actor.tenantId, ownerId: { $eq: String(ownerId) }, id: { $eq: String(parentId) }, kind: 'folder', trashed: false }, transactionOptions());
    if (!folder) throw new HttpError(404, 'folder_not_found');
    // Fence a concurrent folder mutation, including trash.
    await this.items.updateOne({ tenantId: actor.tenantId, id: { $eq: String(parentId) }, revision: folder.revision, trashed: false }, { $inc: { revision: 1 } }, transactionOptions());
  }
  async list(actor: Principal, parentId: string | null, mode: 'folder' | 'trash' | 'starred' | 'shared' | 'search', query = '') {
    const filter: Filter<Stored> = { ...this.visible(actor), trashed: mode === 'trash' };
    if (mode === 'folder') filter.parentId = { $eq: parentId === null ? null : String(parentId) };
    if (mode === 'shared') filter.sharedWith = actor.userId;
    if (mode === 'starred') filter.starredBy = actor.userId;
    if (mode === 'search') filter.name = { $regex: query.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    return (await this.items.find(filter, { projection: { base64: 0 }, ...transactionOptions() }).sort({ kind: -1, name: 1, id: 1 }).limit(200).toArray()).map(x => this.view(actor, x));
  }
  async create(actor: Principal, name: string, parentId: string | null, base64?: string) {
    await this.parent(actor, parentId, actor.userId);
    const row: Stored = { tenantId: actor.tenantId, ownerId: actor.userId, id: randomUUID(), kind: base64 === undefined ? 'folder' : 'file', name, parentId, size: base64 === undefined ? 0 : Buffer.from(base64, 'base64').length,
      ...(base64 === undefined ? {} : { base64 }), trashed: false, starredBy: [], sharedWith: [], revision: 1, updatedAt: new Date().toISOString() };
    try { await this.items.insertOne(row, transactionOptions()); } catch (e) { this.conflict(e); }
    return this.view(actor, row);
  }
  conflict(error: unknown): never {
    if (typeof error === 'object' && error && 'code' in error && error.code === 11000) throw new HttpError(409, 'name_conflict');
    throw error;
  }
  async download(actor: Principal, id: string) {
    const row = await this.items.findOne({ ...this.visible(actor), id, kind: 'file', trashed: false }, transactionOptions());
    if (!row || row.base64 === undefined) throw new HttpError(404, 'file_not_found');
    return { name: row.name, base64: row.base64, size: row.size };
  }
  async mutate(actor: Principal, id: string, revision: number, action: 'rename' | 'move' | 'trash' | 'restore' | 'copy', value?: string | null) {
    const row = await this.items.findOne({ ...this.owned(actor), id }, transactionOptions());
    if (!row) throw new HttpError(404, 'item_not_found');
    if (row.revision !== revision) throw new HttpError(409, 'revision_conflict');
    if (row.trashed && action !== 'restore') throw new HttpError(409, 'item_trashed');
    if (!row.trashed && action === 'restore') throw new HttpError(409, 'not_trashed');
    if (action === 'copy') {
      if (row.kind !== 'file' || row.base64 === undefined || typeof value !== 'string') throw new HttpError(400, 'invalid_copy');
      return this.create(actor, value, row.ownerId === actor.userId ? row.parentId : null, row.base64);
    }
    if (action === 'move' && row.kind === 'folder') {
      // Folder moves are restricted to empty folders to avoid recursive cycles.
      if (await this.items.findOne({ tenantId: actor.tenantId, parentId: id }, transactionOptions())) throw new HttpError(409, 'folder_not_empty');
      if (value === id) throw new HttpError(409, 'invalid_parent');
    }
    if (action === 'trash' && row.kind === 'folder' && await this.items.findOne({ tenantId: actor.tenantId, parentId: id, trashed: false }, transactionOptions())) throw new HttpError(409, 'folder_not_empty');
    if (action === 'move') await this.parent(actor, value ?? null, row.ownerId);
    if (action === 'restore') await this.parent(actor, row.parentId, row.ownerId);
    const patch = action === 'rename' ? { name: String(value) } : action === 'move' ? { parentId: value == null ? null : String(value) } : { trashed: action === 'trash' };
    try {
      const next = await this.items.findOneAndUpdate({ ...this.owned(actor), id: { $eq: String(id) }, revision: { $eq: Number(revision) } }, { $set: { ...patch, updatedAt: new Date().toISOString() }, $inc: { revision: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
      if (!next) throw new HttpError(409, 'revision_conflict');
      return this.view(actor, next);
    } catch (e) { this.conflict(e); }
  }
  async star(actor: Principal, id: string, enabled: boolean) {
    const result = await this.items.updateOne({ ...this.visible(actor), id, trashed: false }, enabled ? { $addToSet: { starredBy: actor.userId } } : { $pull: { starredBy: actor.userId } }, transactionOptions());
    if (!result.matchedCount) throw new HttpError(404, 'item_not_found');
    return { starred: enabled };
  }
  async share(actor: Principal, id: string, userId: string, enabled: boolean) {
    const row = await this.items.findOne({ ...this.owned(actor), id, kind: 'file', trashed: false }, transactionOptions());
    if (!row) throw new HttpError(404, 'file_not_found');
    if (row.ownerId === userId) throw new HttpError(400, 'already_owner');
    await this.items.updateOne({ ...this.owned(actor), id }, enabled ? { $addToSet: { sharedWith: userId } } : { $pull: { sharedWith: userId } }, transactionOptions());
    return { shared: enabled };
  }
}
