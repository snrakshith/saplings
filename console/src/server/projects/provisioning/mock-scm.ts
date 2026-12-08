import type { DatabaseSync } from 'node:sqlite';
import type { GeneratedFile } from '@saplings/mcp';
import type { ProvisioningInput, RepositoryReceipt } from '../../../project-provisioning.js';
import { createHash } from 'node:crypto';
import { ScmFailure, type ScmProvider } from './github.js';
import { canonicalFiles, sourceManifest } from './preview.js';

type Repo = {
  id: string;
  operation: string;
  destination: string;
  files: string | null;
  commit_sha: string | null;
  governed: number;
};
const digest = (value: string) => createHash('sha256').update(value).digest('hex');

/** Durable, isolated and deterministic SCM emulator. Never makes network calls. */
export function sqliteMockScm(db: DatabaseSync): ScmProvider {
  db.exec(`CREATE TABLE IF NOT EXISTS project_provisioning_mock_scm (
    id TEXT PRIMARY KEY, operation TEXT NOT NULL UNIQUE, destination TEXT NOT NULL UNIQUE,
    files TEXT, commit_sha TEXT, governed INTEGER NOT NULL DEFAULT 0
  ) STRICT;`);
  const destination = (input: ProvisioningInput) => input.owner + '/' + input.repository;
  const receipt = (row: Repo): RepositoryReceipt => ({
    id: row.id,
    url: 'https://mock.invalid/' + row.destination,
    branch: 'main',
  });
  function find(input: ProvisioningInput, r: RepositoryReceipt): Repo {
    const row = db
      .prepare('SELECT * FROM project_provisioning_mock_scm WHERE id=? AND destination=?')
      .get(r.id, destination(input)) as Repo | undefined;
    if (!row || r.url !== receipt(row).url || r.branch !== 'main')
      throw new ScmFailure('conflict', 'Mock repository identity mismatch.');
    return row;
  }
  function manifest(files: GeneratedFile[]) {
    return JSON.stringify(sourceManifest(canonicalFiles(files)));
  }
  return {
    async readiness(owner) {
      return { mode: 'mock', owner, status: 'ready', privateOnly: true, checks: [] };
    },
    async availability(input) {
      return db
        .prepare('SELECT 1 FROM project_provisioning_mock_scm WHERE destination=?')
        .get(destination(input))
        ? 'exists'
        : 'unconfirmed';
    },
    async inspect(input, r) {
      find(input, r);
    },
    async create(input, operation, checkpoint) {
      if (input.visibility !== 'private')
        throw new ScmFailure('denied', 'Mock private repository required.');
      const id = 'mock-' + digest(operation).slice(0, 32);
      db.prepare(
        'INSERT INTO project_provisioning_mock_scm(id,operation,destination) VALUES(?,?,?) ON CONFLICT DO NOTHING',
      ).run(id, operation, destination(input));
      const row = db
        .prepare('SELECT * FROM project_provisioning_mock_scm WHERE operation=?')
        .get(operation) as Repo | undefined;
      if (!row || row.destination !== destination(input))
        throw new ScmFailure('conflict', 'Mock repository already exists.');
      const result = receipt(row);
      checkpoint?.(result);
      return result;
    },
    async publish(input, r, files, checkpoint) {
      const row = find(input, r),
        data = manifest(files);
      const commit = digest(JSON.stringify([r.id, data])).slice(0, 40);
      if (row.commit_sha && (row.commit_sha !== commit || row.files !== data))
        throw new ScmFailure('conflict', 'Mock source already differs.');
      db.prepare(
        'UPDATE project_provisioning_mock_scm SET files=?,commit_sha=? WHERE id=? AND (commit_sha IS NULL OR commit_sha=?)',
      ).run(data, commit, r.id, commit);
      checkpoint?.(commit);
      return commit;
    },
    async verify(input, r, commit, files) {
      const row = find(input, r);
      if (row.commit_sha !== commit || row.files !== manifest(files))
        throw new ScmFailure('conflict', 'Mock reviewed source mismatch.');
    },
    async govern(input, r) {
      const row = find(input, r);
      if (!row.commit_sha) throw new ScmFailure('conflict', 'Mock source not published.');
      db.prepare('UPDATE project_provisioning_mock_scm SET governed=1 WHERE id=?').run(r.id);
    },
    async ciEvidence(input, r, commit) {
      const row = find(input, r);
      if (row.commit_sha !== commit) throw new ScmFailure('conflict', 'Mock commit mismatch.');
      return { mode: 'mock', commit, status: 'simulated', runs: [] };
    },
    async verifyPolicy(input, r) {
      if (find(input, r).governed !== 1)
        throw new ScmFailure('conflict', 'Mock governance not applied.');
    },
  };
}
