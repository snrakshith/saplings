import assert from 'node:assert/strict';
import { test } from 'vitest';
import { Worker } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('IDP-02-044 concurrent SQLite CAS publication permits exactly one transition', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'batch14-workers-')),
    path = join(dir, 'db');
  const db = new DatabaseSync(path);
  const workers = [];
  try {
    db.exec(
      "CREATE TABLE software_releases(project_id TEXT,id TEXT,revision INTEGER,status TEXT,PRIMARY KEY(project_id,id));CREATE TABLE software_release_events(project_id TEXT,release_id TEXT,revision INTEGER,action TEXT,PRIMARY KEY(project_id,release_id,revision));INSERT INTO software_releases VALUES('p','r',1,'draft')",
    );
    const gate = new SharedArrayBuffer(8),
      state = new Int32Array(gate);
    const src = `const {workerData,parentPort}=require('node:worker_threads');const {DatabaseSync}=require('node:sqlite');
      const db=new DatabaseSync(workerData.path),state=new Int32Array(workerData.gate);db.exec('PRAGMA busy_timeout=5000');
      Atomics.add(state,0,1);Atomics.notify(state,0);Atomics.wait(state,1,0,5000);
      try{db.exec('BEGIN IMMEDIATE');const current=db.prepare('SELECT revision,status FROM software_releases WHERE project_id=? AND id=?').get('p','r');
      if(current.revision!==1||current.status!=='draft')throw Error('Release changed');
      const r=db.prepare("UPDATE software_releases SET status=?,revision=revision+1 WHERE project_id=? AND id=? AND revision=?").run('published','p','r',1);
      if(!r.changes)throw Error('Release changed');db.prepare('INSERT INTO software_release_events VALUES(?,?,?,?)').run('p','r',2,'publish');db.exec('COMMIT');parentPort.postMessage({ok:true});
      }catch(e){try{db.exec('ROLLBACK')}catch{}parentPort.postMessage({ok:false,message:e.message});}finally{db.close()}`;
    const promises = [0, 1].map(
      () =>
        new Promise((resolve, reject) => {
          const w = new Worker(src, { eval: true, workerData: { path, gate } });
          workers.push(w);
          w.once('message', resolve);
          w.once('error', reject);
          w.once('exit', (c) => {
            if (c) reject(Error('worker exited ' + c));
          });
        }),
    );
    const deadline = Date.now() + 5000;
    while (Atomics.load(state, 0) < 2 && Date.now() < deadline)
      await new Promise((r) => setTimeout(r, 5));
    assert.equal(Atomics.load(state, 0), 2);
    Atomics.store(state, 1, 1);
    Atomics.notify(state, 1, 2);
    const results = await Promise.all(promises);
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.match(results.find((r) => !r.ok).message, /Release changed/);
    assert.equal(db.prepare('SELECT count(*) AS n FROM software_release_events').get().n, 1);
    assert.equal(db.prepare('SELECT revision FROM software_releases').get().revision, 2);
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);
