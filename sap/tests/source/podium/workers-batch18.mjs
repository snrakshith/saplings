/** Run against compiled Console modules after workspace build. */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sqliteBrowserState } from '../dist/server/browser-state.js';
import { DeveloperTeams } from '../dist/server/developer-teams.js';
const dir = mkdtempSync(join(tmpdir(), 'batch18-workers-')),
  path = join(dir, 'db');
const db = new DatabaseSync(path);
const owner = { id: 'owner', role: 'editor', projects: ['p'], environments: ['shared'] },
  member = { ...owner, id: 'member' };
const schema =
  "CREATE TABLE projects(id TEXT PRIMARY KEY);INSERT INTO projects VALUES('p');CREATE TABLE console_browser_state(scope TEXT,kind TEXT,id TEXT,expires INTEGER,payload TEXT,PRIMARY KEY(scope,kind,id));CREATE TABLE cas(id TEXT PRIMARY KEY,revision INTEGER,value TEXT);INSERT INTO cas VALUES('r',1,'original')";
const workers = [];
async function race(mode, data = {}) {
  const gate = new SharedArrayBuffer(8),
    state = new Int32Array(gate);
  const code = `const {parentPort,workerData}=require('node:worker_threads');const {DatabaseSync}=require('node:sqlite');
  (async()=>{const db=new DatabaseSync(workerData.path);db.exec('PRAGMA busy_timeout=5000');const {sqliteBrowserState}=await import(workerData.sessionModule);const {DeveloperTeams}=await import(workerData.teamModule);
  const sessions=sqliteBrowserState(db,Buffer.alloc(32,1),'scope'),teams=new DeveloperTeams(db);
  const g=new Int32Array(workerData.gate);Atomics.add(g,0,1);Atomics.notify(g,0);Atomics.wait(g,1,0,10000);
  try{let result;if(workerData.mode==='session')result=sessions.rotate('old',workerData.id,100);
  else if(workerData.mode==='invite')result=teams.decideInvite('p','team',workerData.member,workerData.invite.id,workerData.invite.token,'accept').status==='accepted';
  else result=db.prepare("UPDATE cas SET revision=revision+1,value=? WHERE id='r' AND revision=1").run(workerData.id).changes===1;
  parentPort.postMessage({ok:result});}catch(e){parentPort.postMessage({ok:false,message:e.message});}finally{db.close();}
  })().catch(e=>{throw e});`;
  const promises = ['a', 'b'].map(
    (id) =>
      new Promise((resolve, reject) => {
        const w = new Worker(code, {
          eval: true,
          workerData: {
            id,
            mode,
            path,
            gate,
            member,
            sessionModule: new URL('../dist/server/browser-state.js', import.meta.url).href,
            teamModule: new URL('../dist/server/developer-teams.js', import.meta.url).href,
            ...data,
          },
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
  const results = await Promise.all(promises);
  assert.equal(results.filter((r) => r.ok).length, 1);
  return results;
}
try {
  db.exec(schema);
  const teams = new DeveloperTeams(db),
    sessions = sqliteBrowserState(db, Buffer.alloc(32, 1), 'scope');
  teams.create('p', owner, { id: 'team', name: 'Team' });
  const invite = teams.invite('p', 'team', owner, 'member', 24);
  const invites = await race('invite', { invite });
  assert.match(invites.find((r) => !r.ok).message, /unavailable/);
  assert.equal(teams.detail('p', 'team', owner).members.length, 2);
  const value = { token: 'fixture', expires: 1000 };
  assert.equal(sessions.put('session', 'old', value, 100), true);
  const r = await race('session');
  assert.equal(sessions.get('session', 'old', 100), undefined);
  assert.deepEqual(sessions.take('session', r[0].ok ? 'a' : 'b', 100), value);
  await race('cas');
  assert.equal(db.prepare("SELECT revision FROM cas WHERE id='r'").get().revision, 2);
  console.log('Batch 18 two-worker invitation, session and CAS tests passed');
} finally {
  await Promise.all(workers.map((w) => w.terminate()));
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
