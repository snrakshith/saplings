/** Run after building Console; this tests the actual compiled release store in two workers. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConsoleStore } from '../dist/server/store.js';
const dir = mkdtempSync(join(tmpdir(), 'batch14-native-workers-')),
  path = join(dir, 'db');
const store = new ConsoleStore(path),
  workers = [];
try {
  store.addProject({ id: 'p', name: 'Project' });
  store.developerTeams.create(
    'p',
    { id: 'owner', role: 'admin', projects: [] },
    { id: 'platform', name: 'Platform' },
  );
  const plan = { files: [{ path: 'index.ts', content: 'export {};' }] };
  const release = store.softwareReleases.create(
    'p',
    'editor',
    {
      name: 'api',
      owner: 'platform',
      version: '1.0.0',
      profile: 'node',
      fileCount: 1,
      digest: createHash('sha256').update(JSON.stringify(plan)).digest('hex'),
    },
    plan,
  );
  const gate = new SharedArrayBuffer(8),
    state = new Int32Array(gate),
    moduleUrl = new URL('../dist/server/software-releases.js', import.meta.url).href;
  const code = `const {parentPort,workerData}=require('node:worker_threads');
    const {DatabaseSync}=require('node:sqlite');
    (async()=>{const {SoftwareReleaseStore}=await import(workerData.moduleUrl);
      const db=new DatabaseSync(workerData.path),state=new Int32Array(workerData.gate);
      db.exec('PRAGMA busy_timeout=5000');const store=new SoftwareReleaseStore(db);
      Atomics.add(state,0,1);Atomics.notify(state,0);Atomics.wait(state,1,0,10000);
      try{const result=store.transition('p',workerData.id,workerData.actor,1,'publish');parentPort.postMessage({ok:true,status:result.status});}
      catch(e){parentPort.postMessage({ok:false,message:e.message});}finally{db.close();}
    })().catch(e=>{throw e});`;
  const promises = ['operator-a', 'operator-b'].map(
    (actor) =>
      new Promise((resolve, reject) => {
        const w = new Worker(code, {
          eval: true,
          workerData: { moduleUrl, path, gate, id: release.id, actor },
        });
        workers.push(w);
        w.once('message', resolve);
        w.once('error', reject);
        w.once('exit', (n) => {
          if (n) reject(Error('Worker exited ' + n));
        });
      }),
  );
  const deadline = Date.now() + 10000;
  while (Atomics.load(state, 0) < 2 && Date.now() < deadline)
    await new Promise((r) => setTimeout(r, 10));
  assert.equal(Atomics.load(state, 0), 2);
  Atomics.store(state, 1, 1);
  Atomics.notify(state, 1, 2);
  const outcomes = await Promise.all(promises);
  assert.equal(outcomes.filter((x) => x.ok).length, 1);
  assert.match(outcomes.find((x) => !x.ok).message, /changed/i);
  assert.equal(
    store.softwareReleases.history('p', release.id).items.filter((e) => e.action === 'publish')
      .length,
    1,
  );
  console.log('Actual release-store concurrent publication passed');
} finally {
  await Promise.all(workers.map((w) => w.terminate()));
  store.close();
  rmSync(dir, { recursive: true, force: true });
}
