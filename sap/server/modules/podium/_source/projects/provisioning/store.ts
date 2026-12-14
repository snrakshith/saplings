import { backgroundAuthorization } from './worker-authorization.js';
import type { CatalogComponentStore } from '../../catalog/catalog-components.js';
import type { DeveloperTeams } from '../../teams/developer-teams.js';
import { qualifyExistingSource } from './qualification.js';
import { existingCategories } from '../../../project-provisioning.js';
import { sqliteMockScm } from './mock-scm.js';
import type { ScmProvider } from './github.js';
import { LiveProvisioning, type Qualification } from './live.js';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  createSourceArchive,
  loadSnapshot,
  type GeneratedFile,
  type PackageSnapshot,
} from '@saplings/mcp';
import type {
  MockOperation,
  ProvisioningOptions,
  ProvisioningPreview,
} from '../../../project-provisioning.js';
import { InputError } from '../../input.js';
import {
  canonicalFiles,
  createTemplateSource,
  existingTemplateChoices,
  hash,
  planDigest,
  sourceManifest,
  sourceProvenance,
  validateInput,
} from './preview.js';

const ttl = 15 * 60 * 1000;
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digestPattern = /^[a-f0-9]{64}$/;
type PreviewRow = { actor: string; data: string; files: string; expires_at: number };
type OperationRow = { data: string; digest: string; preview_id: string };

/** Durable review and simulation storage. No SCM calls or active project registration. */
export class ProjectProvisioningStore {
  readonly live: LiveProvisioning;
  readonly mockPipeline: LiveProvisioning;
  readonly mockScm: ScmProvider;
  constructor(
    private readonly db: DatabaseSync,
    private readonly snapshot: () => PackageSnapshot = loadSnapshot,
    private readonly now: () => number = Date.now,
    reuse?: { catalog: CatalogComponentStore; teams: DeveloperTeams },
  ) {
    this.live = new LiveProvisioning(db, now, 'live', reuse);
    this.mockPipeline = new LiveProvisioning(db, now, 'mock');
    this.mockScm = sqliteMockScm(db);
    db.exec(`
      CREATE TABLE IF NOT EXISTS project_provisioning_previews (
        id TEXT PRIMARY KEY, actor TEXT NOT NULL, data TEXT NOT NULL,
        files TEXT NOT NULL, expires_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS project_provisioning_mock_operations (
        id TEXT PRIMARY KEY, actor TEXT NOT NULL, request_key TEXT NOT NULL,
        preview_id TEXT NOT NULL UNIQUE, digest TEXT NOT NULL, data TEXT NOT NULL,
        created_at INTEGER NOT NULL, UNIQUE(actor, request_key)
      ) STRICT;
    `);
  }

  background(hostToken: string) {
    return backgroundAuthorization(this.db, hostToken, this.now);
  }
  options(
    owners: string[],
    mockEnabled: boolean,
    liveEnabled = false,
    qualified: Qualification = {},
    provider?: ScmProvider,
  ): ProvisioningOptions {
    const snapshot = this.snapshot(),
      digest = hash(JSON.stringify(snapshot));
    return {
      templates: existingTemplateChoices(snapshot),
      owners,
      mockEnabled,
      liveEnabled,
      mockPipelineEnabled: mockEnabled,
      qualifiedCategories: liveEnabled
        ? existingCategories.filter(
            (id) =>
              qualified[id] === digest &&
              !(provider?.qualificationBlockers?.(id, digest).length ?? 0),
          )
        : [],
    };
  }

  purgeExpiredReviews() {
    return Number(
      this.db
        .prepare('DELETE FROM project_provisioning_previews WHERE expires_at <= ?')
        .run(this.now()).changes,
    );
  }
  preview(
    actor: string,
    value: unknown,
    owners: readonly string[],
    provider?: ScmProvider,
  ): ProvisioningPreview {
    const input = validateInput(value, owners);
    if (
      this.db.prepare('SELECT 1 FROM projects WHERE id = ?').get(input.id) ||
      this.live.reserved(input.id)
    )
      throw new InputError('That project key is already in use.', 409);
    const source = createTemplateSource(input, this.snapshot());
    const qualification = qualifyExistingSource(source.files);
    qualification.blockers = [
      ...new Set([
        ...qualification.blockers,
        ...source.blockers,
        ...(provider?.sourceBlockers?.(source.files) ?? []),
        ...(provider?.qualificationBlockers?.(input.category, source.snapshotDigest) ?? []),
      ]),
    ].sort();
    const preview: ProvisioningPreview = {
      id: randomUUID(),
      input,
      digest: source.digest,
      snapshotDigest: source.snapshotDigest,
      sourceCommit: source.sourceCommit,
      manifest: sourceManifest(source.files),
      expiresAt: this.now() + ttl,
      qualification,
      provenance: source.provenance,
    };
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare('DELETE FROM project_provisioning_previews WHERE expires_at <= ?')
        .run(this.now());
      const count = this.db
        .prepare('SELECT count(*) AS n FROM project_provisioning_previews')
        .get() as { n: number };
      if (count.n >= 32)
        throw new InputError('Review capacity reached; wait for existing reviews to expire.', 429);
      this.db
        .prepare('INSERT INTO project_provisioning_previews VALUES (?,?,?,?,?)')
        .run(
          preview.id,
          actor,
          JSON.stringify(preview),
          JSON.stringify(source.files),
          preview.expiresAt,
        );
      this.db.exec('COMMIT');
      return preview;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private reviewed(actor: string, id: string, digest: string) {
    const row = this.db
      .prepare(
        'SELECT actor,data,files,expires_at FROM project_provisioning_previews WHERE id = ? AND actor = ?',
      )
      .get(id, actor) as PreviewRow | undefined;
    if (!row || row.expires_at <= this.now())
      throw new InputError('Review expired or not found.', 409);
    const preview = JSON.parse(row.data) as ProvisioningPreview;
    const files = canonicalFiles(JSON.parse(row.files)) as GeneratedFile[];
    if (
      preview.id !== id ||
      preview.digest !== digest ||
      planDigest(preview.input, preview.snapshotDigest, preview.sourceCommit, files) !== digest ||
      JSON.stringify(sourceManifest(files)) !== JSON.stringify(preview.manifest)
    )
      throw new InputError('Reviewed source digest does not match.', 409);
    return { preview, files };
  }

  archive(actor: string, id: string, digest: unknown) {
    if (!idPattern.test(id) || typeof digest !== 'string' || !digestPattern.test(digest))
      throw new InputError('Invalid review identity.');
    const { preview, files } = this.reviewed(actor, id, digest);
    if (
      qualifyExistingSource(files).blockers.some(
        (b) =>
          b.startsWith('Possible embedded credential:') ||
          b.startsWith('Disallowed credential file:'),
      )
    )
      throw new InputError('Source archive is blocked by credential preflight.', 409);
    const result = createSourceArchive({ files });
    if (preview.provenance && preview.provenance.archiveSha256 !== result.sha256)
      throw new InputError('Reviewed archive differs.', 409);
    return {
      filename: preview.input.id + '.tar',
      sha256: result.sha256,
      base64: result.archive.toString('base64'),
    };
  }

  async checkDestination(
    actor: string,
    id: string,
    digest: unknown,
    owners: readonly string[],
    provider: ScmProvider,
  ) {
    if (!idPattern.test(id) || typeof digest !== 'string' || !digestPattern.test(digest))
      throw new InputError('Invalid review identity.');
    const { preview } = this.reviewed(actor, id, digest);
    validateInput(preview.input, owners);
    if (!provider.availability) throw new InputError('Destination inspection is unavailable.', 503);
    return { availability: await provider.availability(preview.input) };
  }

  submitLive(
    actor: string,
    id: unknown,
    digest: unknown,
    key: unknown,
    owners: readonly string[],
    qualified: Qualification,
    mode: 'live' | 'mock' = 'live',
    provider?: ScmProvider,
  ) {
    const engine = mode === 'mock' ? this.mockPipeline : this.live;
    if (
      typeof id !== 'string' ||
      !idPattern.test(id) ||
      typeof digest !== 'string' ||
      !digestPattern.test(digest) ||
      typeof key !== 'string' ||
      !idPattern.test(key)
    )
      throw new InputError('Invalid review or idempotency key.');
    const previous = engine.replay(actor, key, id, digest, owners);
    if (previous) return previous;
    const { preview, files } = this.reviewed(actor, id, digest);
    const snapshot = this.snapshot();
    if (hash(JSON.stringify(snapshot)) !== preview.snapshotDigest)
      throw new InputError('Template snapshot changed; review again.', 409);
    const pinned = sourceProvenance(preview.input, snapshot, files);
    if (
      mode === 'live' &&
      ((provider?.qualificationBlockers?.(preview.input.category, preview.snapshotDigest).length ??
        0) ||
        qualifyExistingSource(files).blockers.length ||
        (provider?.sourceBlockers?.(files).length ?? 0) ||
        pinned.blockers.length ||
        !preview.provenance ||
        JSON.stringify(pinned.provenance) !== JSON.stringify(preview.provenance))
    )
      throw new InputError(
        'Existing source does not satisfy mandatory preflight policy; review blockers.',
        409,
      );
    return engine.submit(actor, key, preview, files, owners, qualified);
  }

  simulate(
    actor: string,
    id: unknown,
    digest: unknown,
    key: unknown,
    owners: readonly string[],
  ): MockOperation {
    if (
      typeof id !== 'string' ||
      !idPattern.test(id) ||
      typeof digest !== 'string' ||
      !digestPattern.test(digest) ||
      typeof key !== 'string' ||
      !idPattern.test(key)
    )
      throw new InputError('Invalid review or idempotency key.');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const previous = this.db
        .prepare(
          'SELECT data,digest,preview_id FROM project_provisioning_mock_operations WHERE actor = ? AND request_key = ?',
        )
        .get(actor, key) as OperationRow | undefined;
      if (previous) {
        if (previous.digest !== digest || previous.preview_id !== id)
          throw new InputError('Idempotency key already used for another review.', 409);
        const operation = JSON.parse(previous.data) as MockOperation;
        validateInput(operation.input, owners);
        this.db.exec('COMMIT');
        return operation;
      }
      const { preview } = this.reviewed(actor, id, digest);
      validateInput(preview.input, owners);
      if (hash(JSON.stringify(this.snapshot())) !== preview.snapshotDigest)
        throw new InputError('Template snapshot changed; review the project again.', 409);
      if (this.db.prepare('SELECT 1 FROM projects WHERE id = ?').get(preview.input.id))
        throw new InputError('That project key is already in use.', 409);
      if (
        this.db
          .prepare('SELECT 1 FROM project_provisioning_mock_operations WHERE preview_id = ?')
          .get(id)
      )
        throw new InputError('Review already submitted; reuse the original request key.', 409);
      const count = this.db
        .prepare('SELECT count(*) AS n FROM project_provisioning_mock_operations')
        .get() as { n: number };
      if (count.n >= 1000) throw new InputError('Simulation history capacity reached.', 429);
      const operationId = randomUUID();
      const operation: MockOperation = {
        id: operationId,
        previewId: id,
        digest,
        input: preview.input,
        mode: 'mock',
        status: 'mock_completed',
        createdAt: this.now(),
        receipt: hash(JSON.stringify(['mock', operationId, digest])),
        steps: [
          'repository-create',
          'source-publish',
          'source-verify',
          'governance',
          'catalog-registration',
        ].map((stage) => ({ stage, status: 'simulated' as const })),
      };
      this.db
        .prepare('INSERT INTO project_provisioning_mock_operations VALUES (?,?,?,?,?,?,?)')
        .run(operation.id, actor, key, id, digest, JSON.stringify(operation), operation.createdAt);
      this.db.exec('COMMIT');
      return operation;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  list(actor: string): MockOperation[] {
    const rows = this.db
      .prepare(
        'SELECT data FROM project_provisioning_mock_operations WHERE actor = ? ORDER BY created_at DESC,id DESC LIMIT 50',
      )
      .all(actor) as { data: string }[];
    return rows.map((row) => JSON.parse(row.data) as MockOperation);
  }
}
