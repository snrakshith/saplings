import { randomUUID } from 'node:crypto';
import type { Collection, Db } from 'mongodb';
import { digestToken, hashPassword, issueToken, verifyPassword } from './credentials.ts';
import type { Principal, Role, SessionView } from '../../shared/identity.ts';
import { transactionOptions } from '../db/transaction.ts';
import {jsonObject} from '../../shared/validation.ts';
import { HttpError } from '../app/errors.ts';

interface Member { tenantId: string; userId: string; email: string; password: string; role: Role; active: boolean; invited?: boolean; epoch?: number; oidcIssuer?: string; oidcSubject?: string; businessGrants?: Record<string, 'read' | 'write'> }
interface Session { id: string; tenantId: string; userId: string; digest: string; expiresAt: Date; epoch?: number; tenantEpoch?: number }
export interface TenantPolicy { revision:number; passwordMinLength:number; requireNumbers:boolean; requireSymbols:boolean; sessionMinutes:number }
const defaultPolicy:TenantPolicy={revision:0,passwordMinLength:12,requireNumbers:false,requireSymbols:false,sessionMinutes:480};
interface Tenant { id: string; active: boolean; createdAt: Date; epoch?: number; policy?:TenantPolicy }
interface Challenge { digest: string; tenantId: string; userId: string; purpose: 'invite' | 'recovery'; expiresAt: Date }
interface Audit { tenantId: string; actor: string; action: string; target: string; at: Date }
interface Outbox extends Audit { id: string; deliveredAt?: Date }
export interface IdentityRepository {
  policy(tenantId:string):Promise<TenantPolicy>;
  savePolicy(actor:Principal,raw:unknown):Promise<TenantPolicy>;
  invite(actor: Principal, email: string, role: Exclude<Role, 'owner'>): Promise<{ code: string; expiresAt: string }>;
  recover(actor: Principal, userId: string): Promise<{ code: string; expiresAt: string }>;
  redeem(tenantId: string, code: string, password: string): Promise<void>;
  tenantStatus(tenantId: string): Promise<{ id: string; active: boolean }>;
  suspend(actor: Principal): Promise<void>;
  setBusinessGrants(actor: Principal, userId: string, grants: Record<string, 'read' | 'write'>): Promise<void>;
  loginOidc(tenantId: string, issuer: string, subject: string): Promise<SessionView | null>;
  linkOidc(actor: Principal, userId: string, issuer: string, subject: string): Promise<void>;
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
  pendingAudit(tenantId: string): Promise<Outbox[]>;
  acknowledgeAudit(actor: Principal, id: string): Promise<void>;
  record(actor: Principal, action: string, target: string): Promise<void>;
}
export class MongoIdentityRepository implements IdentityRepository {
  readonly users: Collection<Member>;
  readonly sessions: Collection<Session>;
  readonly audits: Collection<Audit>;
  readonly tenants: Collection<Tenant>;
  readonly challenges: Collection<Challenge>;
  readonly outbox: Collection<Outbox>;
  readonly dummy: Promise<string>;
  constructor(db: Db) {
    this.users = db.collection<Member>('sap_members');
    this.sessions = db.collection<Session>('sap_sessions');
    this.audits = db.collection<Audit>('sap_audit');
    this.tenants = db.collection<Tenant>('sap_tenants');
    this.challenges = db.collection<Challenge>('sap_identity_challenges');
    this.outbox = db.collection<Outbox>('sap_audit_outbox');
    this.dummy = hashPassword(issueToken());
  }
  async initialize() {
    await Promise.all([
      this.tenants.createIndex({ id: 1 }, { unique: true }),
      this.challenges.createIndex({ digest: 1 }, { unique: true }),
      this.challenges.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.challenges.createIndex({ tenantId: 1, userId: 1, purpose: 1 }, { unique: true }),
      this.users.createIndex({ tenantId: 1, email: 1 }, { unique: true }),
      this.users.createIndex({ tenantId: 1, userId: 1 }, { unique: true }),
      this.users.createIndex({ tenantId: 1, oidcIssuer: 1, oidcSubject: 1 }, { unique: true, partialFilterExpression: { oidcIssuer: { $exists: true }, oidcSubject: { $exists: true } } }),
      this.users.createIndex({ tenantId: 1, role: 1 }, { unique: true, partialFilterExpression: { role: 'owner' } }),
      this.sessions.createIndex({ digest: 1 }, { unique: true }),
      this.sessions.createIndex({ id: 1 }, { unique: true }),
      this.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      this.sessions.createIndex({ tenantId: 1, userId: 1 }),
      this.audits.createIndex({ tenantId: 1, at: -1 }),
      this.outbox.createIndex({ id: 1 }, { unique: true }),
      this.outbox.createIndex({ tenantId: 1, deliveredAt: 1, at: 1 }),
    ]);
  }
  async bootstrap(tenantId: string, email: string, password: string) {
    await this.tenants.updateOne({ id: tenantId }, { $setOnInsert: { id: tenantId, active: true, createdAt: new Date() } }, { ...transactionOptions(), upsert: true });
    const existing = await this.users.findOne({ tenantId, role: 'owner' }, transactionOptions());
    if (existing) return;
    await this.users.updateOne({ tenantId, role: 'owner' }, { $setOnInsert: {
      tenantId, userId: randomUUID(), email: email.toLowerCase(), password: await hashPassword(password), role: 'owner', active: true,
    } }, { ...transactionOptions(), upsert: true });
  }
  async login(tenantId: string, email: string, password: string): Promise<SessionView | null> {
    const member = await this.users.findOne({ tenantId, email: email.toLowerCase() }, transactionOptions());
    const verified = await verifyPassword(password, member?.password ?? await this.dummy);
    const tenant = await this.tenants.findOne({ id: tenantId, active: true }, transactionOptions());
    if (!verified || !member?.active || !tenant) return null;
    return this.createSession(member, tenant, 'session.login');
  }
  async loginOidc(tenantId: string, issuer: string, subject: string) {
    const member = await this.users.findOne({ tenantId, oidcIssuer: issuer, oidcSubject: subject, active: true }, transactionOptions());
    const tenant = await this.tenants.findOne({ id: tenantId, active: true }, transactionOptions());
    return member && tenant ? this.createSession(member, tenant, 'session.oidc') : null;
  }
  async setBusinessGrants(actor: Principal, userId: string, grants: Record<string, 'read' | 'write'>) {
    if (actor.role !== 'owner' && actor.role !== 'admin') throw new HttpError(403, 'forbidden');
    const result = await this.users.updateOne({ tenantId: actor.tenantId, userId, role: { $in: ['editor','viewer'] }, active: true }, { $set: { businessGrants: grants }, $inc: { epoch: 1 } }, transactionOptions());
    if (!result.matchedCount) throw new HttpError(404, 'member_not_found');
    await this.sessions.deleteMany({ tenantId: actor.tenantId, userId }, transactionOptions());
    await this.record(actor, 'member.business_grants', userId);
  }
  async linkOidc(actor: Principal, userId: string, issuer: string, subject: string) {
    if (actor.role !== 'owner' && actor.role !== 'admin') throw new HttpError(403, 'forbidden');
    const roles: Role[] = actor.role === 'owner' ? ['owner', 'admin', 'editor', 'viewer'] : ['editor', 'viewer'];
    const filter = { tenantId: actor.tenantId, userId, role: { $in: roles }, active: true };
    try {
      const result = await this.users.updateOne(filter, subject ? { $set: { oidcIssuer: issuer, oidcSubject: subject }, $inc: { epoch: 1 } } : { $unset: { oidcIssuer: '', oidcSubject: '' }, $inc: { epoch: 1 } }, transactionOptions());
      if (!result.matchedCount) throw new HttpError(404, 'member_not_found');
    } catch (error) { if (typeof error === 'object' && error && 'code' in error && error.code === 11000) throw new HttpError(409, 'oidc_subject_in_use'); throw error; }
    await this.sessions.deleteMany({ tenantId: actor.tenantId, userId }, transactionOptions());
    await this.record(actor, subject ? 'account.oidc.link' : 'account.oidc.unlink', userId);
  }
  async createSession(member: Member, tenant: Tenant, action: string): Promise<SessionView> {
    const tenantId = member.tenantId;
    const token = issueToken();
    const session = { id: randomUUID(), tenantId, userId: member.userId, digest: await digestToken(token), epoch: member.epoch ?? 0, tenantEpoch: tenant.epoch ?? 0, expiresAt: new Date(Date.now() + (tenant.policy??defaultPolicy).sessionMinutes * 60_000) };
    const principal = this.principal(member, session.id);
    await this.sessions.insertOne(session, transactionOptions());
    try { await this.record(principal, action, session.id); }
    catch (error) { await this.sessions.deleteOne({ id: session.id }, transactionOptions()); throw error; }
    return { token, principal, expiresAt: session.expiresAt.toISOString() };
  }
  principal(member: Member, sessionId: string): Principal {
    return { tenantId: member.tenantId, userId: member.userId, email: member.email, role: member.role, sessionId, businessGrants: member.businessGrants ?? {} };
  }
  async resolve(token: string): Promise<Principal | null> {
    const session = await this.sessions.findOne({ digest: await digestToken(token), expiresAt: { $gt: new Date() } }, transactionOptions());
    if (!session) return null;
    const tenant = await this.tenants.findOne({ id: session.tenantId, active: true }, transactionOptions());
    if (!tenant || (tenant.epoch ?? 0) !== (session.tenantEpoch ?? 0)) return null;
    const member = await this.users.findOne({ tenantId: session.tenantId, userId: session.userId, active: true }, transactionOptions());
    return member && (member.epoch ?? 0) === (session.epoch ?? 0) ? this.principal(member, session.id) : null;
  }
  async revoke(actor: Principal) {
    await this.sessions.deleteOne({ id: actor.sessionId, tenantId: actor.tenantId, userId: actor.userId }, transactionOptions());
    await this.record(actor, 'session.logout', actor.sessionId);
  }
  async listSessions(actor: Principal) {
    const rows = await this.sessions.find({ tenantId: actor.tenantId, userId: actor.userId, expiresAt: { $gt: new Date() } }).sort({ expiresAt: -1 }).limit(100).toArray();
    return rows.map(({ id, expiresAt }) => ({ id, expiresAt: expiresAt.toISOString(), current: id === actor.sessionId }));
  }
  async revokeSession(actor: Principal, id: string) {
    const result = await this.sessions.deleteOne({ tenantId: actor.tenantId, userId: actor.userId, id }, transactionOptions());
    if (!result.deletedCount) throw new HttpError(404, 'session_not_found');
    await this.record(actor, 'session.revoke', id);
  }
  async changePassword(actor: Principal, current: string, replacement: string) {
    await this.assertPassword(actor.tenantId,replacement);
    const filter = { tenantId: actor.tenantId, userId: actor.userId, active: true };
    const member = await this.users.findOne(filter, transactionOptions());
    if (!member || !(await verifyPassword(current, member.password))) throw new HttpError(403, 'invalid_credentials');
    const result = await this.users.updateOne({ ...filter, password: member.password }, { $set: { password: await hashPassword(replacement) }, $inc: { epoch: 1 } }, transactionOptions());
    if (!result.modifiedCount) throw new HttpError(409, 'credential_conflict');
    await this.sessions.deleteMany({ tenantId: actor.tenantId, userId: actor.userId }, transactionOptions());
    await this.record(actor, 'account.password_changed', actor.userId);
  }
  async members(tenantId: string): Promise<Array<Omit<Member, 'password'>>> {
    return (await this.users.find({ tenantId }, transactionOptions()).sort({ email: 1 }).limit(200).toArray())
      .map(({ tenantId, userId, email, role, active, businessGrants }) => ({ tenantId, userId, email, role, active, businessGrants: businessGrants ?? {} }));
  }
  async addMember(actor: Principal, email: string, password: string, role: Exclude<Role, 'owner'>) {
    if (actor.role !== 'owner' && (actor.role !== 'admin' || role === 'admin')) throw new HttpError(403, 'forbidden');
    await this.assertPassword(actor.tenantId,password);
    const userId = randomUUID();
    try { await this.users.insertOne({ tenantId: actor.tenantId, userId, email: email.toLowerCase(), password: await hashPassword(password), role, active: true }, transactionOptions()); }
    catch (error) { if (typeof error === 'object' && error && 'code' in error && error.code === 11000) throw new HttpError(409, 'member_exists'); throw error; }
    await this.record(actor, 'member.add', userId);
  }
  async changeMember(actor: Principal, userId: string, role: Exclude<Role, 'owner'>, active: boolean) {
    if (actor.userId === userId || !['owner', 'admin'].includes(actor.role) || (actor.role === 'admin' && role === 'admin')) throw new HttpError(403, 'forbidden');
    const result = await this.users.updateOne({ tenantId: actor.tenantId, userId, role: { $in: actor.role === 'owner' ? ['admin', 'editor', 'viewer'] : ['editor', 'viewer'] } }, { $set: { role, active, invited: false }, $inc: { epoch: 1 } }, transactionOptions());
    if (!result.matchedCount) throw new HttpError(404, 'member_not_found');
    await this.sessions.deleteMany({ tenantId: actor.tenantId, userId }, transactionOptions());
    await this.challenges.deleteMany({ tenantId: actor.tenantId, userId }, transactionOptions());
    await this.record(actor, 'member.change', userId);
  }
  async policy(tenantId:string){const tenant=await this.tenants.findOne({id:{$eq:tenantId}},transactionOptions());if(!tenant)throw new HttpError(404,'tenant_not_found');return tenant.policy??defaultPolicy;}
  async assertPassword(tenantId:string,password:string){const p=await this.policy(tenantId);if(password.length<p.passwordMinLength||p.requireNumbers&&!/\d/.test(password)||p.requireSymbols&&!/[^A-Za-z0-9\s]/.test(password))throw new HttpError(400,'password_policy_violation');}
  async savePolicy(actor:Principal,raw:unknown){if(actor.role!=='owner'||!transactionOptions().session)throw new HttpError(403,'forbidden');if(!jsonObject(raw)||typeof raw.expectedRevision!=='number'||!Number.isSafeInteger(raw.expectedRevision)||typeof raw.passwordMinLength!=='number'||!Number.isInteger(raw.passwordMinLength)||raw.passwordMinLength<12||raw.passwordMinLength>128||typeof raw.requireNumbers!=='boolean'||typeof raw.requireSymbols!=='boolean'||typeof raw.sessionMinutes!=='number'||!Number.isInteger(raw.sessionMinutes)||raw.sessionMinutes<5||raw.sessionMinutes>480)throw new HttpError(400,'invalid_identity_policy');const old=await this.policy(actor.tenantId);if(old.revision!==raw.expectedRevision)throw new HttpError(409,'identity_policy_conflict');const policy:TenantPolicy={revision:old.revision+1,passwordMinLength:raw.passwordMinLength,requireNumbers:raw.requireNumbers,requireSymbols:raw.requireSymbols,sessionMinutes:raw.sessionMinutes};const filter={id:{$eq:actor.tenantId},...(old.revision===0?{'policy.revision':{$exists:false}}:{'policy.revision':old.revision})};if(!(await this.tenants.updateOne(filter,{$set:{policy},$inc:{epoch:1}},transactionOptions())).modifiedCount)throw new HttpError(409,'identity_policy_conflict');await this.sessions.deleteMany({tenantId:actor.tenantId},transactionOptions());await this.record(actor,'tenant.policy.update',actor.tenantId);return policy;}
  async tenantStatus(tenantId: string) {
    const tenant = await this.tenants.findOne({ id: tenantId }, transactionOptions());
    if (!tenant) throw new HttpError(404, 'tenant_not_found');
    return { id: tenant.id, active: tenant.active };
  }
  async suspend(actor: Principal) {
    if (actor.role !== 'owner') throw new HttpError(403, 'forbidden');
    await this.tenants.updateOne({ id: actor.tenantId }, { $set: { active: false }, $inc: { epoch: 1 } }, transactionOptions());
    await this.sessions.deleteMany({ tenantId: actor.tenantId }, transactionOptions());
    await this.challenges.deleteMany({ tenantId: actor.tenantId }, transactionOptions());
    await this.record(actor, 'tenant.suspend', actor.tenantId);
  }
  async resume(tenantId: string) {
    const result = await this.tenants.updateOne({ id: tenantId }, { $set: { active: true } }, transactionOptions());
    if (!result.matchedCount) throw new HttpError(404, 'tenant_not_found');
    await this.record({ tenantId, userId: 'local-operator', email: '', role: 'owner', sessionId: 'cli' }, 'tenant.resume', tenantId);
  }
  async issueChallenge(actor: Principal, userId: string, purpose: Challenge['purpose']) {
    const code = issueToken();
    const expiresAt = new Date(Date.now() + 30 * 60_000);
    await this.challenges.replaceOne({ tenantId: actor.tenantId, userId, purpose }, { tenantId: actor.tenantId, userId, purpose, digest: await digestToken(code), expiresAt }, { ...transactionOptions(), upsert: true });
    await this.record(actor, 'account.' + purpose + '.issued', userId);
    return { code, expiresAt: expiresAt.toISOString() };
  }
  async invite(actor: Principal, email: string, role: Exclude<Role, 'owner'>) {
    if (actor.role !== 'owner' && (actor.role !== 'admin' || role === 'admin')) throw new HttpError(403, 'forbidden');
    const userId = randomUUID();
    try { await this.users.insertOne({ tenantId: actor.tenantId, userId, email: email.toLowerCase(), password: await hashPassword(issueToken()), role, active: false, invited: true }, transactionOptions()); }
    catch (error) { if (typeof error === 'object' && error && 'code' in error && error.code === 11000) throw new HttpError(409, 'member_exists'); throw error; }
    return this.issueChallenge(actor, userId, 'invite');
  }
  async recover(actor: Principal, userId: string) {
    if (!['owner', 'admin'].includes(actor.role)) throw new HttpError(403, 'forbidden');
    const member = await this.users.findOne({ tenantId: actor.tenantId, userId, role: { $in: actor.role === 'owner' ? ['admin', 'editor', 'viewer'] : ['editor', 'viewer'] } }, transactionOptions());
    if (!member || (!member.active && !member.invited)) throw new HttpError(404, 'member_not_found');
    return this.issueChallenge(actor, userId, member.active ? 'recovery' : 'invite');
  }
  async redeem(tenantId: string, code: string, password: string) {
    await this.assertPassword(tenantId,password);
    if (!(await this.tenants.findOne({ id: tenantId, active: true }, transactionOptions()))) throw new HttpError(400, 'invalid_challenge');
    const challenge = await this.challenges.findOneAndDelete({ tenantId, digest: await digestToken(code), expiresAt: { $gt: new Date() } }, transactionOptions());
    if (!challenge) throw new HttpError(400, 'invalid_challenge');
    const filter = { tenantId, userId: challenge.userId, active: challenge.purpose === 'recovery', ...(challenge.purpose === 'invite' ? { invited: true } : {}) };
    const updated = await this.users.findOneAndUpdate(filter, { $set: { active: true, invited: false, password: await hashPassword(password) }, $inc: { epoch: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
    if (!updated) throw new HttpError(400, 'invalid_challenge');
    await this.sessions.deleteMany({ tenantId, userId: challenge.userId }, transactionOptions());
    await this.challenges.deleteMany({ tenantId, userId: challenge.userId }, transactionOptions());
    await this.record(this.principal(updated, 'challenge'), 'account.' + challenge.purpose + '.redeemed', challenge.userId);
  }
  async record(actor: Principal, action: string, target: string) {
    const event = { tenantId: actor.tenantId, actor: actor.userId, action, target, at: new Date() };
    await this.audits.insertOne(event, transactionOptions());
    await this.outbox.insertOne({ ...event, id: randomUUID() }, transactionOptions());
  }
  async pendingAudit(tenantId: string) {
    return this.outbox.find({ tenantId, deliveredAt: { $exists: false } }, { ...transactionOptions(), projection: { _id: 0 } }).sort({ at: 1, id: 1 }).limit(100).toArray();
  }
  async acknowledgeAudit(actor: Principal, id: string) {
    const changed = await this.outbox.updateOne({ tenantId: actor.tenantId, id, deliveredAt: { $exists: false } }, { $set: { deliveredAt: new Date() } }, transactionOptions());
    if (!changed.matchedCount && !(await this.outbox.findOne({ tenantId: actor.tenantId, id }, transactionOptions()))) throw new HttpError(404, 'outbox_not_found');
  }
  async audit(tenantId: string): Promise<Audit[]> {
    return this.audits.find({ tenantId }, { ...transactionOptions(), projection: { _id: 0 } }).sort({ at: -1 }).limit(200).toArray();
  }
}
