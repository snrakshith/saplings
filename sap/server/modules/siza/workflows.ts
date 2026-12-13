import { randomUUID } from 'node:crypto';
import type { Collection, Db } from 'mongodb';
import type { Principal } from '../../../shared/identity.ts';
import type { FeatureId, SizaRecord } from '../../../shared/siza.ts';
import { findFeature, transitionAllowed, evaluateFlag } from '../../../shared/siza.ts';
import type { JsonObject } from '../../../shared/contracts.ts';
import { transactionOptions } from '../../db/transaction.ts';
import { HttpError } from '../../app/errors.ts';

interface Stored extends SizaRecord { tenantId: string }
interface Submission { id: string; tenantId: string; formId: string; userId: string; answers: string[]; at: string }
interface Enrollment { tenantId: string; courseId: string; userId: string; completed: number[]; at: string }
export interface SizaRepository {
  list(tenantId: string, feature: FeatureId): Promise<SizaRecord[]>;
  create(actor: Principal, feature: FeatureId, input: { name: string; data: JsonObject }): Promise<SizaRecord>;
  transition(actor: Principal, feature: FeatureId, id: string, revision: number, to: string): Promise<SizaRecord>;
  update(actor: Principal, feature: FeatureId, id: string, revision: number, input: { name: string; data: JsonObject }): Promise<SizaRecord>;
  evaluate(tenantId: string, id: string, account: string): Promise<{ enabled: boolean }>;
  submit(actor: Principal, id: string, answers: string[]): Promise<{ id: string }>;
  submissions(tenantId: string, id: string): Promise<Array<Omit<Submission, 'tenantId'>>>;
  learn(actor: Principal, id: string, lesson: number): Promise<{ completed: number[] }>;
}
const present = ({ id, feature, name, data, state, revision, updatedAt, updatedBy }: Stored): SizaRecord =>
  ({ id, feature, name, data, state, revision, updatedAt, updatedBy });
export class MongoSizaRepository implements SizaRepository {
  readonly records: Collection<Stored>;
  readonly responses: Collection<Submission>;
  readonly enrollments: Collection<Enrollment>;
  constructor(db: Db) {
    this.records = db.collection<Stored>('sap_siza_records');
    this.responses = db.collection<Submission>('sap_siza_responses');
    this.enrollments = db.collection<Enrollment>('sap_siza_learning');
  }
  async initialize() {
    await Promise.all([
      this.records.createIndex({ tenantId: 1, feature: 1, id: 1 }, { unique: true }),
      this.records.createIndex({ tenantId: 1, feature: 1, updatedAt: -1, id: 1 }),
      this.responses.createIndex({ tenantId: 1, formId: 1, at: -1 }),
      this.enrollments.createIndex({ tenantId: 1, courseId: 1, userId: 1 }, { unique: true }),
    ]);
  }
  async list(tenantId: string, feature: FeatureId) {
    return (await this.records.find({ tenantId, feature }, transactionOptions()).sort({ updatedAt: -1, id: 1 }).limit(100).toArray()).map(present);
  }
  async create(actor: Principal, feature: FeatureId, input: { name: string; data: JsonObject }) {
    const definition = findFeature(feature);
    if (!definition) throw new HttpError(404, 'unknown_feature');
    const doc: Stored = { ...input, tenantId: actor.tenantId, id: randomUUID(), feature, state: definition.initial,
      revision: 1, updatedAt: new Date().toISOString(), updatedBy: actor.userId };
    await this.records.insertOne(doc, transactionOptions());
    return present(doc);
  }
  async transition(actor: Principal, feature: FeatureId, id: string, revision: number, to: string) {
    const filter = { tenantId: actor.tenantId, feature, id };
    const current = await this.records.findOne(filter, transactionOptions());
    if (!current) throw new HttpError(404, 'not_found');
    if (current.revision !== revision) throw new HttpError(409, 'revision_conflict');
    if (!transitionAllowed(feature, current.state, to)) throw new HttpError(409, 'invalid_transition');
    const next = await this.records.findOneAndUpdate({ ...filter, revision }, { $set: { state: to, updatedAt: new Date().toISOString(), updatedBy: actor.userId }, $inc: { revision: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
    if (!next) throw new HttpError(409, 'revision_conflict');
    return present(next);
  }
  async update(actor: Principal, feature: FeatureId, id: string, revision: number, input: { name: string; data: JsonObject }) {
    const filter = { tenantId: actor.tenantId, feature, id };
    const current = await this.records.findOne(filter, transactionOptions());
    if (!current) throw new HttpError(404, 'not_found');
    if (current.revision !== revision) throw new HttpError(409, 'revision_conflict');
    // Published/closed records are immutable until returned to draft; preserve answer and lesson indexes.
    if (['published', 'archived', 'closed', 'trashed', 'won', 'lost'].includes(current.state)) throw new HttpError(409, 'record_not_editable');
    const item = await this.records.findOneAndUpdate({ ...filter, revision }, { $set: { ...input, updatedAt: new Date().toISOString(), updatedBy: actor.userId }, $inc: { revision: 1 } }, { ...transactionOptions(), returnDocument: 'after' });
    if (!item) throw new HttpError(409, 'revision_conflict');
    return present(item);
  }
  async evaluate(tenantId: string, id: string, account: string) {
    const record = await this.records.findOne({ tenantId, feature: 'flags', id }, transactionOptions());
    if (!record) throw new HttpError(404, 'not_found');
    return { enabled: evaluateFlag(present(record), account) };
  }
  async submit(actor: Principal, id: string, answers: string[]) {
    const form = await this.records.findOne({ tenantId: actor.tenantId, feature: 'forma', id, state: 'published' }, transactionOptions());
    if (!form) throw new HttpError(404, 'published_form_not_found');
    if (!Array.isArray(form.data.questions) || answers.length !== form.data.questions.length) throw new HttpError(400, 'answer_count');
    const response = { id: randomUUID(), tenantId: actor.tenantId, formId: id, userId: actor.userId, answers, at: new Date().toISOString() };
    await this.responses.insertOne(response, transactionOptions());
    return { id: response.id };
  }
  async submissions(tenantId: string, id: string) {
    return (await this.responses.find({ tenantId, formId: id }, transactionOptions()).sort({ at: -1 }).limit(100).toArray())
      .map(({ id: responseId, formId, userId, answers, at }) => ({ id: responseId, formId, userId, answers, at }));
  }
  async learn(actor: Principal, id: string, lesson: number) {
    const course = await this.records.findOne({ tenantId: actor.tenantId, feature: 'lms', id, state: 'published' }, transactionOptions());
    if (!course) throw new HttpError(404, 'published_course_not_found');
    if (!Array.isArray(course.data.lessons) || lesson >= course.data.lessons.length) throw new HttpError(400, 'invalid_lesson');
    const filter = { tenantId: actor.tenantId, courseId: id, userId: actor.userId };
    try {
      await this.enrollments.updateOne(filter, { $setOnInsert: { ...filter, at: new Date().toISOString() }, $addToSet: { completed: lesson } }, { ...transactionOptions(), upsert: true });
    } catch (error) {
      if (!(typeof error === 'object' && error && 'code' in error && error.code === 11000)) throw error;
      if (transactionOptions().session) throw new HttpError(409, 'learning_retry');
      await this.enrollments.updateOne(filter, { $addToSet: { completed: lesson } }, transactionOptions());
    }
    const result = await this.enrollments.findOne(filter, transactionOptions());
    return { completed: (result?.completed ?? []).sort((a, b) => a - b) };
  }
}
