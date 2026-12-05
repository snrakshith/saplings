/** Host-supplied pg Pool; opt-in live contract, never uses production credentials. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {postgresBrowserState,migratePostgres,createPostgresConsoleRepository} from '../dist/server/postgres-repository.js';
export async function runBatch18PostgresContract(pool){
  await migratePostgres(pool);const scope='batch18:'+randomUUID(),s=postgresBrowserState(pool,Buffer.alloc(32,7),scope),value={token:'fixture',expires:Date.now()+60000};
  const now=Date.now();try{
    assert.equal(await s.put('session','old',value,now),true);
    assert.equal(await s.put('session','old',value,now),false);
    const r=await Promise.all([s.rotate('old','a',now),s.rotate('old','b',now)]);assert.equal(r.filter(Boolean).length,1);
    assert.equal(await s.get('session','old',now),undefined);assert.deepEqual(await s.take('session',r[0]?'a':'b',now),value);
    assert.equal(await s.take('session',r[0]?'a':'b',now),undefined);
    const repo=createPostgresConsoleRepository(pool),id='test-'+randomUUID();
    try{assert.equal(await repo.createProject({id,name:'Fixture'}),true);const results=await Promise.all([repo.renameProject(id,1,'A'),repo.renameProject(id,1,'B')]);assert.equal(results.filter(Boolean).length,1);}
    finally{await pool.query('DELETE FROM console_pg_projects WHERE id=$1',[id]);}
  }finally{await pool.query('DELETE FROM console_pg_browser_state WHERE scope=$1',[scope]);}
}
