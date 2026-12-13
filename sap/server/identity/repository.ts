import { randomUUID } from 'node:crypto';
import type { Collection, Db } from 'mongodb';
import { digestToken, hashPassword, issueToken, verifyPassword } from './credentials.ts';
import type { Principal, Role, SessionView } from '../../shared/identity.ts';
import { HttpError } from '../app/errors.ts';

interface Member { tenantId: string; userId: string; email: string; password: string; role: Role; active: boolean }
interface Session { id: string; tenantId: string; userId: string; digest: string; expiresAt: Date }
interface Audit { tenantId: string; actor: string; action: string; target: string; at: Date }
export interface IdentityRepository {
  login(tenantId: string, email: string, password: string): Promise<SessionView | null>;
  resolve(token: string): Promise<Principal | null>;
  revoke(principal: Principal): Promise<void>;
  listSessions(principal: Principal): Promise<Array<{ id: string; expiresAt: string; current: boolean }>>;
  revokeSession(principal: Principal, id: string): Promise<void>;
  changePassword(principal: Principal, current: string, replacement: string): Promise<void>;
  members(tenantId: string): Promise<Array<Omit<Member, 'password'>>>;
  addMember(actor: Principal, email: string, password: string, role: Exclude<Role, 'owner'>): Promise<void>;
  changeMember(actor: Principal, userId: string, role: Exclude<Role, 'owner'>, active: boolean): Promise<void>;
  audit(tenantId: string): Promise<Audit[]>;
  record(actor: Principal, action: string, target: string): Promise<void>;
}
export class MongoIdentityRepository implements IdentityRepository {
  readonly users: Collection<Member>;
  readonly sessions: Collection<Session>;
  readonly audits: Collection<Audit>;
  readonly dummy: Promise<string>;
  constructor(db: Db) {
    this.users = db.collection<Member>('sap_members');
    this.sessions = db.collection<Session>('sap_sessions');
    this.audits = db.collection<Audit>('sap_audit');
    this.dummy = hashPassword(issueToken());
  }
  async initialize() {
    await Promise.all([
      this.users.createIndex({ tenantId: 1, email: 1 }, { unique: true }),
      this.users.createIndex({ tenantId: 1, userId: 1 }, { unique: true }),
      this.users.createIndex({ tenantId: 1, role: 1 }, { unique: true, partialFilterExpression: { role: 'owner' } }),
      this.sessions.createIndex({ digest: 1 }, { unique: true }),
      this.sessions.createIndex({ id: 1 }, { unique: true }),
      this.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.sessions.createIndex({ tenantId: 1, userId: 1 }),
      this.audits.createIndex({ tenantId: 1, at: -1 }),
    ]);
  }
  async bootstrap(tenantId: string, email: string, password: string) {
    const existing = await this.users.findOne({ tenantId, role: 'owner' });
    if (existing) return;
    await this.users.updateOne({ tenantId, role: 'owner' }, { $setOnInsert: {
      tenantId, userId: randomUUID(), email: email.toLowerCase(), password: await hashPassword(password), role: 'owner', active: true,
    } }, { upsert: true });
  }
  async login(tenantId: string, email: string, password: string): Promise<SessionView | null> {
    const member = await this.users.findOne({ tenantId, email: email.toLowerCase() });
    const verified = await verifyPassword(password, member?.password ?? await this.dummy);
    if (!verified || !member?.active) return null;
    const token = issueToken();
    const session = { id: randomUUID(), tenantId, userId: member.userId, digest: digestToken(token), expiresAt: new Date(Date.now() + 8 * 3600_000) };
    const principal = this.principal(member, session.id);
    await this.sessions.insertOne(session);
    try { await this.record(principal, 'session.login', session.id); }
    catch (error) { await this.sessions.deleteOne({ id: session.id }); throw error; }
    return { token, principal, expiresAt: session.expiresAt.toISOString() };
  }
  principal(member: Member, sessionId: string): Principal {
    return { tenantId: member.tenantId, userId: member.userId, email: member.email, role: member.role, sessionId };
  }
  async resolve(token: string): Promise<Principal | null> {
    const session = await this.sessions.findOne({ digest: digestToken(token), expiresAt: { $gt: new Date() } });
    if (!session) return null;
    const member = await this.users.findOne({ tenantId: session.tenantId, userId: session.userId, active: true });
    return member ? this.principal(member, session.id) : null;
  }
  async revoke(actor: Principal) {
    await this.sessions.deleteOne({ id: actor.sessionId, tenantId: actor.tenantId, userId: actor.userId });
    await this.record(actor, 'session.logout', actor.sessionId);
  }
  async listSessions(actor: Principal) {
    const rows = await this.sessions.find({ tenantId: actor.tenantId, userId: actor.userId, expiresAt: { $gt: new Date() } }).sort({ expiresAt: -1 }).limit(100).toArray();
    return rows.map(({ id, expiresAt }) => ({ id, expiresAt: expiresAt.toISOString(), current: id === actor.sessionId }));
  }
  async revokeSession(actor: Principal, id: string) {
    const result = await this.sessions.deleteOne({ tenantId: actor.tenantId, userId: actor.userId, id });
    if (!result.deletedCount) throw new HttpError(404, 'session_not_found');
    await this.record(actor, 'session.revoke', id);
  }
  async changePassword(actor: Principal, current: string, replacement: string) {
    const filter = { tenantId: actor.tenantId, userId: actor.userId, active: true };
    const member = await this.users.findOne(filter);
    if (!member || !(await verifyPassword(current, member.password))) throw new HttpError(403, 'invalid_credentials');
    const result = await this.users.updateOne({ ...filter, password: member.password }, { $set: { password: await hashPassword(replacement) } });
    if (!result.modifiedCount) throw new HttpError(409, 'credential_conflict');
    await this.sessions.deleteMany({ tenantId: actor.tenantId, userId: actor.userId });
    await this.record(actor, 'account.password_changed', actor.userId);
  }
  async members(tenantId: string): Promise<Array<Omit<Member, 'password'>>> {
    return (await this.users.find({ tenantId }).sort({ email: 1 }).limit(200).toArray())
      .map(({ tenantId, userId, email, role, active }) => ({ tenantId, userId, email, role, active }));
  }
  async addMember(actor: Principal, email: string, password: string, role: Exclude<Role, 'owner'>) {
    if (actor.role !== 'owner' && (actor.role !== 'admin' || role === 'admin')) throw new HttpError(403, 'forbidden');
    const userId = randomUUID();
    try { await this.users.insertOne({ tenantId: actor.tenantId, userId, email: email.toLowerCase(), password: await hashPassword(password), role, active: true }); }
    catch (error) { if (typeof error === 'object' && error && 'code' in error && error.code === 11000) throw new HttpError(409, 'member_exists'); throw error; }
    await this.record(actor, 'member.add', userId);
  }
  async changeMember(actor: Principal, userId: string, role: Exclude<Role, 'owner'>, active: boolean) {
    if (actor.userId === userId || !['owner', 'admin'].includes(actor.role) || (actor.role === 'admin' && role === 'admin')) throw new HttpError(403, 'forbidden');
    const result = await this.users.updateOne({ tenantId: actor.tenantId, userId, role: { $in: actor.role === 'owner' ? ['admin', 'editor', 'viewer'] : ['editor', 'viewer'] } }, { $set: { role, active } });
    if (!result.matchedCount) throw new HttpError(404, 'member_not_found');
    await this.sessions.deleteMany({ tenantId: actor.tenantId, userId });
    await this.record(actor, 'member.change', userId);
  }
  async record(actor: Principal, action: string, target: string) {
    await this.audits.insertOne({ tenantId: actor.tenantId, actor: actor.userId, action, target, at: new Date() });
  }
  async audit(tenantId: string): Promise<Audit[]> {
    return this.audits.find({ tenantId }, { projection: { _id: 0 } }).sort({ at: -1 }).limit(200).toArray();
  }
}
