import { DatabaseSync } from 'node:sqlite';
import { LiveProvisioning } from '../../dist/server/projects/provisioning/live.js';
import { sqliteMockScm } from '../../dist/server/projects/provisioning/mock-scm.js';

const [path, id, stage] = process.argv.slice(2);
if (!path || !id || !['create', 'publish', 'verify', 'govern', 'register'].includes(stage))
  throw Error('Invalid crash fixture arguments.');

const db = new DatabaseSync(path);
try {
  const engine = new LiveProvisioning(db, () => 1000, 'mock');
  const scm = sqliteMockScm(db);
  const provider = { ...scm };
  if (stage === 'register') {
    db.function('fixture_crash', () => {
      process.kill(process.pid, 'SIGKILL');
      return 0;
    });
    db.exec(
      'CREATE TEMP TRIGGER crash_registration AFTER INSERT ON project_provisioning_mock_registrations BEGIN SELECT fixture_crash(); END;',
    );
  } else {
    provider[stage] = async (...args) => {
      await scm[stage](...args);
      process.kill(process.pid, 'SIGKILL');
    };
  }
  await engine.advance('local-admin', id, provider, ['example-org'], {});
} finally {
  db.close();
}
