import type { DatabaseSync } from 'node:sqlite';
import { InputError } from './input.js';

const applicationCondition =
  "a.project_id=r.project_id AND a.release=r.id AND (a.state<>'archived' OR EXISTS(SELECT 1 FROM idp_operations o WHERE o.project_id=a.project_id AND o.app=a.id AND o.state='active'))";
const consumerCondition =
  "d.project_id=r.project_id AND target.name=r.name AND target.owner=r.owner AND source.status='active' AND NOT EXISTS(SELECT 1 FROM software_releases other WHERE other.project_id=r.project_id AND other.name=r.name AND other.owner=r.owner AND other.id<>r.id AND other.status='published')";

/** Exact application release pins and conservative component-level dependency checks. */
export function releaseArchivePreflight(db: DatabaseSync, project: string, id: string) {
  const release = db
    .prepare('SELECT id,revision,status FROM software_releases WHERE project_id=? AND id=?')
    .get(project, id);
  if (!release) throw new InputError('Release not found.', 404);
  const applications = db
    .prepare(
      'SELECT a.id,a.state FROM software_releases r JOIN idp_applications a ON ' +
        applicationCondition +
        ' WHERE r.project_id=? AND r.id=? ORDER BY a.id LIMIT 51',
    )
    .all(project, id);
  const components = db
    .prepare(
      'SELECT source.id,source.name FROM software_releases r JOIN catalog_dependencies d ON d.project_id=r.project_id JOIN catalog_components target ON target.project_id=d.project_id AND target.id=d.target_id JOIN catalog_components source ON source.project_id=d.project_id AND source.id=d.source_id WHERE ' +
        consumerCondition +
        " AND r.project_id=? AND r.id=? AND r.status='published' ORDER BY source.id LIMIT 51",
    )
    .all(project, id);
  return {
    revision: Number(release.revision),
    allowed: release.status !== 'archived' && !applications.length && !components.length,
    applications: applications.slice(0, 50),
    components: components.slice(0, 50),
    truncated: applications.length > 50 || components.length > 50,
  };
}
export function assertReleaseArchiveAllowed(db: DatabaseSync, project: string, id: string) {
  if (!releaseArchivePreflight(db, project, id).allowed)
    throw new InputError('Active release references prevent archival.', 409);
}
/** Install after application and component schemas. Database guards protect other write paths too. */
export function installReleaseSafety(db: DatabaseSync) {
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS batch14_release_events_immutable_replace BEFORE INSERT ON software_release_events
      WHEN EXISTS(SELECT 1 FROM software_release_events e WHERE e.project_id=NEW.project_id AND e.release_id=NEW.release_id AND e.revision=NEW.revision)
      BEGIN SELECT RAISE(ABORT,'Release events are append-only'); END;
    CREATE TRIGGER IF NOT EXISTS batch14_release_events_immutable_update BEFORE UPDATE ON software_release_events
      BEGIN SELECT RAISE(ABORT,'Release events are append-only'); END;
    CREATE TRIGGER IF NOT EXISTS batch14_release_events_immutable_delete BEFORE DELETE ON software_release_events
      BEGIN SELECT RAISE(ABORT,'Release events are append-only'); END;
    CREATE TRIGGER IF NOT EXISTS batch14_release_archive_guard BEFORE UPDATE OF status ON software_releases
      WHEN NEW.status='archived' AND OLD.status<>'archived' AND (
        EXISTS(SELECT 1 FROM software_releases r JOIN idp_applications a ON ${applicationCondition} WHERE r.project_id=OLD.project_id AND r.id=OLD.id)
        OR (OLD.status='published' AND EXISTS(SELECT 1 FROM software_releases r JOIN catalog_dependencies d ON d.project_id=r.project_id JOIN catalog_components target ON target.project_id=d.project_id AND target.id=d.target_id JOIN catalog_components source ON source.project_id=d.project_id AND source.id=d.source_id WHERE ${consumerCondition} AND r.project_id=OLD.project_id AND r.id=OLD.id))
      ) BEGIN SELECT RAISE(ABORT,'Active release references prevent archival'); END;
  `);
}
