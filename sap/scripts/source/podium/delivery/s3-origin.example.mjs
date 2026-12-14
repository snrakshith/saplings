/** Operator-controlled example. Run from a built monorepo; configure a dedicated read-only AWS role. */
import {DatabaseSync} from 'node:sqlite';
import {isAbsolute} from 'node:path';
import {S3Client} from '@aws-sdk/client-s3';
import {S3StorageAdapter} from '@saplings/adapters/aws';
import {sqliteWebsiteOriginSource} from '../../dist/server/flow/website-store.js';

export function createOriginConfiguration(){
 const file=process.env.SAPLINGS_DELIVERY_SQLITE_FILE??'';
 const region=process.env.AWS_REGION??'',bucket=process.env.SAPLINGS_DELIVERY_ARTIFACT_BUCKET??'';
 if(!isAbsolute(file)||!/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region)||!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket))throw Error('Absolute SQLite path, AWS region and reviewed bucket required.');
 const bindings=JSON.parse(process.env.SAPLINGS_DELIVERY_ORIGIN_BINDINGS??'[]');
 if(!Array.isArray(bindings)||!bindings.length)throw Error('Explicit origin host bindings required.');
 const db=new DatabaseSync(file,{readOnly:true});
 db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=3000;');
 const s3=new S3Client({region,maxAttempts:2});
 return {source:sqliteWebsiteOriginSource(db),storage:new S3StorageAdapter(s3,bucket),bindings,close(){s3.destroy();db.close();}};
}
