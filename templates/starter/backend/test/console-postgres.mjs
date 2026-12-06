// Disposable database only. Resolve pg from the existing Starter workspace, no new dependency.
import pg from 'pg';
import { runBatch18PostgresContract } from '../../../../console/test/postgres-batch18-contract.mjs';
const raw=process.env.SAPLINGS_CONSOLE_TEST_DATABASE_URL;
if(process.env.SAPLINGS_CONSOLE_POSTGRES_TEST!=='1'||!raw)throw Error('Explicit disposable PostgreSQL acceptance opt-in required.');
const url=new URL(raw);
if(!['postgres:','postgresql:'].includes(url.protocol)||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||!/^\/saplings_console_test_[a-z0-9_]{1,40}$/.test(url.pathname)||url.search||url.hash)throw Error('Use a dedicated local saplings_console_test_* database without connection overrides.');
const settings={connectionString:raw,connectionTimeoutMillis:3000,statement_timeout:10000,max:4};
const a=new pg.Pool(settings),b=new pg.Pool(settings);
try{
  await runBatch18PostgresContract(a,b);
  console.log('Console PostgreSQL acceptance contract passed (two independent pools).');
}finally{await Promise.allSettled([a.end(),b.end()]);}
