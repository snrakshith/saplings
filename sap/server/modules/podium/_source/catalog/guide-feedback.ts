import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { InputError, object } from '../input.js';

export function guideFeedback(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS console_guide_feedback (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
    actor TEXT NOT NULL, topic TEXT NOT NULL, body TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS console_guide_feedback_project
    ON console_guide_feedback(project_id, created_at, id);`);
  return {
    submit(projectId: string, actor: string, value: unknown) {
      const input = object(value);
      if (
        Object.keys(input).length !== 2 ||
        typeof input.topic !== 'string' ||
        !['search_capabilities', 'get_package_api', 'get_adapter_contract'].includes(input.topic) ||
        typeof input.text !== 'string' ||
        !input.text.trim() ||
        Buffer.byteLength(input.text, 'utf8') > 2000 ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(input.text)
      )
        throw new InputError('Provide feedback of up to 2000 UTF-8 bytes.');
      const id = randomUUID();
      const result = db
        .prepare(
          `INSERT INTO console_guide_feedback
        SELECT ?,?,?,?,?,? WHERE
        (SELECT count(*) FROM console_guide_feedback WHERE project_id = ?) < 1000`,
        )
        .run(id, projectId, actor, input.topic, input.text.trim(), Date.now(), projectId);
      if (!result.changes) throw new InputError('Project feedback limit reached.', 429);
      return { id };
    },
    list(projectId: string) {
      return db
        .prepare(
          `SELECT id, actor, topic, body AS text, created_at AS createdAt
        FROM console_guide_feedback WHERE project_id = ?
        ORDER BY created_at DESC, id DESC LIMIT 100`,
        )
        .all(projectId);
    },
  };
}
