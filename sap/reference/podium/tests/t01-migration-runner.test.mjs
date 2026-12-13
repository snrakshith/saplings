import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPostgresMigrations} from '../dist/server/persistence/postgres/postgres-migration-runner.js';
function fixture(){
 let committed=[],staged=null,applied=[],stagedSql=null,releases=0,locks=0,fail='';
 const pool={async connect(){return {async query(sql,values){
  if(sql==='BEGIN'){assert.equal(staged,null);staged=structuredClone(committed);stagedSql=[...applied];}
  else if(sql==='COMMIT'){committed=staged;applied=stagedSql;staged=null;stagedSql=null;}
  else if(sql==='ROLLBACK'){staged=null;stagedSql=null;}
  else if(sql==='SELECT pg_advisory_xact_lock(1800512)'){assert.ok(staged);locks++;}
  else if(sql.startsWith('CREATE TABLE IF NOT EXISTS console_pg_schema_versions')){assert.ok(staged);}
  else if(sql==='SELECT version,digest FROM console_pg_schema_versions ORDER BY version')return {rows:structuredClone(staged),rowCount:staged.length};
  else if(sql.startsWith('INSERT INTO console_pg_schema_versions'))staged.push({version:values[0],digest:values[1]});
  else{assert.ok(staged);if(sql===fail)throw Error('fixture DDL failure');stagedSql.push(sql);}
  return {rows:[],rowCount:0};
 },release(){releases++;}};}};
 return {pool,ledger:()=>structuredClone(committed),sql:()=>[...applied],failOn(value){fail=value;},counts:()=>({releases,locks})};
}
const v1={version:1,sql:'CREATE TABLE fixture_one(id integer);'},v2={version:2,sql:'CREATE TABLE fixture_two(id integer);'};
test('migration runner applies only new versions and rejects tampering, gaps and downgrade',async()=>{
 const f=fixture();
 await applyPostgresMigrations(f.pool,[v1]);assert.equal(f.ledger().length,1);
 await applyPostgresMigrations(f.pool,[v1,v2]);assert.deepEqual(f.sql(),[v1.sql,v2.sql]);
 await applyPostgresMigrations(f.pool,[v1,v2]);assert.deepEqual(f.sql(),[v1.sql,v2.sql]);
 assert.equal(f.ledger().every(row=>/^[a-f0-9]{64}$/.test(row.digest)),true);
 await assert.rejects(applyPostgresMigrations(f.pool,[{...v1,sql:'changed'},v2]),/history mismatch/i);
 await assert.rejects(applyPostgresMigrations(f.pool,[v1]),/Downgrade/);
 await assert.rejects(applyPostgresMigrations(f.pool,[v1,{version:3,sql:'gap'}]),/Noncontiguous/);
 assert.deepEqual(f.sql(),[v1.sql,v2.sql]);assert.deepEqual(f.counts(),{releases:6,locks:6});
});
test('migration failure rolls back both DDL and ledger, and retry can succeed',async()=>{
 const f=fixture();await applyPostgresMigrations(f.pool,[v1]);
 const v3={version:3,sql:'CREATE TABLE fixture_three(id integer);'};
 f.failOn(v3.sql);await assert.rejects(applyPostgresMigrations(f.pool,[v1,v2,v3]),/fixture DDL failure/);
 assert.deepEqual(f.sql(),[v1.sql]);assert.equal(f.ledger().length,1);
 f.failOn('');await applyPostgresMigrations(f.pool,[v1,v2,v3]);
 assert.deepEqual(f.sql(),[v1.sql,v2.sql,v3.sql]);assert.equal(f.ledger().length,3);
});
