import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import {
  releaseArchivePreflight,
  assertReleaseArchiveAllowed,
  installReleaseSafety,
} from '../platforms/podium/src/server/release-archive-safety.ts';
function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE software_releases(project_id TEXT,id TEXT,name TEXT,owner TEXT,revision INTEGER,status TEXT,PRIMARY KEY(project_id,id));
  CREATE TABLE software_release_events(project_id TEXT,release_id TEXT,revision INTEGER,action TEXT,actor TEXT,at TEXT,PRIMARY KEY(project_id,release_id,revision));
  CREATE TABLE idp_applications(project_id TEXT,id TEXT,release TEXT,state TEXT,PRIMARY KEY(project_id,id));
  CREATE TABLE idp_operations(project_id TEXT,app TEXT,state TEXT);
  CREATE TABLE catalog_components(project_id TEXT,id TEXT,name TEXT,owner TEXT,status TEXT,PRIMARY KEY(project_id,id));
  CREATE TABLE catalog_dependencies(project_id TEXT,source_id TEXT,target_id TEXT);
  INSERT INTO software_releases VALUES('p','r1','api','team',2,'published');`);
  installReleaseSafety(db);
  return db;
}
test('exact application binding blocks archive; foreign project binding does not', () => {
  const db = setup();
  try {
    db.exec("INSERT INTO idp_applications VALUES('other','a','r1','ready')");
    assert.equal(releaseArchivePreflight(db, 'p', 'r1').allowed, true);
    db.exec("INSERT INTO idp_applications VALUES('p','a','r1','draft')");
    assert.equal(releaseArchivePreflight(db, 'p', 'r1').allowed, false);
    assert.throws(() => assertReleaseArchiveAllowed(db, 'p', 'r1'), /references/);
    assert.throws(
      () => db.exec("UPDATE software_releases SET status='archived' WHERE id='r1'"),
      /references/,
    );
    db.exec("UPDATE idp_applications SET state='archived' WHERE project_id='p'");
    assert.equal(releaseArchivePreflight(db, 'p', 'r1').allowed, true);
    db.exec("INSERT INTO idp_operations VALUES('p','a','active')");
    assert.equal(releaseArchivePreflight(db, 'p', 'r1').allowed, false);
  } finally {
    db.close();
  }
});
test('last published release with active component consumers is blocked', () => {
  const db = setup();
  try {
    db.exec(
      "INSERT INTO catalog_components VALUES('p','api','api','team','active'),('p','consumer','consumer','team','active');INSERT INTO catalog_dependencies VALUES('p','consumer','api')",
    );
    assert.equal(releaseArchivePreflight(db, 'p', 'r1').components.length, 1);
    assert.throws(
      () => db.exec("UPDATE software_releases SET status='archived' WHERE id='r1'"),
      /references/,
    );
    db.exec("INSERT INTO software_releases VALUES('p','r2','api','team',2,'published')");
    assert.equal(releaseArchivePreflight(db, 'p', 'r1').allowed, true);
    db.exec("UPDATE software_releases SET status='archived' WHERE id='r1'");
    assert.equal(releaseArchivePreflight(db, 'p', 'r2').allowed, false);
  } finally {
    db.close();
  }
});
test('append-only event table rejects update/delete/replace', () => {
  const db = setup();
  try {
    db.exec(
      "INSERT INTO software_release_events VALUES('p','r1',1,'create','editor','2026-01-01'),('p','r1',2,'publish','operator','2026-01-01')",
    );
    assert.throws(() => db.exec("UPDATE software_release_events SET actor='fake'"), /append-only/);
    assert.throws(() => db.exec('DELETE FROM software_release_events'), /append-only/);
    assert.throws(
      () =>
        db.exec(
          "INSERT OR REPLACE INTO software_release_events VALUES('p','r1',2,'archive','fake','2026-01-01')",
        ),
      /append-only/,
    );
    assert.equal(db.prepare('SELECT count(*) AS n FROM software_release_events').get().n, 2);
  } finally {
    db.close();
  }
});
test('archive blocker output is bounded and fails closed', () => {
  const db = setup();
  try {
    const add = db.prepare("INSERT INTO idp_applications VALUES('p',?,'r1','ready')");
    for (let i = 0; i < 51; i++) add.run('a' + i);
    const p = releaseArchivePreflight(db, 'p', 'r1');
    assert.equal(p.applications.length, 50);
    assert.equal(p.truncated, true);
    assert.equal(p.allowed, false);
  } finally {
    db.close();
  }
});
