/** Host module example: resolver must return a reviewed CA and operation-bound credentials from a secret manager.
 * Never read credentials from request parameters or log them. pg already exists in the monorepo. */
import pg from 'pg';
import {postgresHealthSql,postgresReplicationSql} from '../../dist/server/altair/postgres-health.js';
export function postgresNativeProbe(resolveCredentials){
 return async ({scope,operation,hostname,signal})=>{
  if(signal.aborted||!/^[-a-z0-9]+-rw\.pd-[a-f0-9]{32}\.svc$/.test(hostname))throw Error('Native probe denied.');
  const credentials=await resolveCredentials(scope,operation);
  if(!credentials||typeof credentials.password!=='string'||!credentials.password||typeof credentials.ca!=='string'||!credentials.ca.includes('BEGIN CERTIFICATE'))throw Error('Native probe credentials unavailable.');
  // The monitored application role must have pg_read_all_stats for replication visibility.
  const client=new pg.Client({host:hostname,port:5432,database:'app',user:'app',password:credentials.password,ssl:{ca:credentials.ca,rejectUnauthorized:true,servername:hostname},connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:5000});
  const abort=()=>{void client.end().catch(()=>{});};
  signal.addEventListener('abort',abort,{once:true});
  try{
   await client.connect();if(signal.aborted)throw Error('Native probe cancelled.');
   const health=(await client.query(postgresHealthSql)).rows[0];
   const repl=(await client.query(postgresReplicationSql)).rows[0];
   if(!health||!repl||signal.aborted)throw Error('Native probe failed.');
   return {database:health.database,user:health.username,tls:health.tls===true,writable:health.writable===true,replicas:Number(repl.replicas),streamingReplicas:Number(repl.streaming),maxReplayLagBytes:repl.lag===null?null:Number(repl.lag)};
  }finally{signal.removeEventListener('abort',abort);await client.end().catch(()=>{});}
 };
}
