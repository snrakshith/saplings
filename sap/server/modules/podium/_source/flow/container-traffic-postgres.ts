import type {PgQuery} from '../persistence/postgres/postgres-repository.js';
import type {RuntimeScope} from '../../shared/runtime-operations.js';
import type {TrafficSelection} from './traffic-promotion.js';
import {trafficSelectionKey,validTrafficOperationId,type TrafficSelectionStore} from './container-traffic-journal.js';

/** Migration body for the integration owner to register in the shared registry.
 * No request-time DDL or fallback to SQLite. */
export const postgresContainerTrafficSelectionSql=`
CREATE TABLE IF NOT EXISTS console_pg_container_traffic_selection(
 project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,
 environment TEXT NOT NULL CHECK(environment IN ('development','staging','production','test')),
 service TEXT NOT NULL,revision BIGINT NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
 operation_id TEXT NOT NULL,previous_operation_id TEXT,
 PRIMARY KEY(project_id,tenant_id,environment,service),
 FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id),
 CHECK(previous_operation_id IS NULL OR previous_operation_id<>operation_id)
);
`;
const where='project_id=$1 AND tenant_id=$2 AND environment=$3 AND service=$4';
export class PostgresContainerTrafficSelection implements TrafficSelectionStore{
 constructor(private readonly db:PgQuery){}
 async get(scope:RuntimeScope,service:string):Promise<TrafficSelection|null>{
  const row=(await this.db.query('SELECT revision,operation_id,previous_operation_id FROM console_pg_container_traffic_selection WHERE '+where,[...trafficSelectionKey(scope,service)])).rows[0];
  if(!row)return null;
  const revision=Number(row.revision);
  if(!Number.isSafeInteger(revision)||revision<1)throw Error('Invalid traffic revision.');
  return {revision,operationId:String(row.operation_id),previousOperationId:row.previous_operation_id===null?null:String(row.previous_operation_id)};
 }
 async select(scope:RuntimeScope,service:string,expected:number,target:string,previous:string|null){
  const keys=trafficSelectionKey(scope,service);
  if(!Number.isSafeInteger(expected)||expected<0||expected>=Number.MAX_SAFE_INTEGER||!validTrafficOperationId(target)||
   (previous!==null&&(!validTrafficOperationId(previous)||previous===target)))return false;
  if(expected===0){
   if(previous!==null)return false;
   return (await this.db.query('INSERT INTO console_pg_container_traffic_selection(project_id,tenant_id,environment,service,revision,operation_id,previous_operation_id) VALUES($1,$2,$3,$4,1,$5,NULL) ON CONFLICT DO NOTHING',[...keys,target])).rowCount===1;
  }
  if(previous===null)return false;
  return (await this.db.query('UPDATE console_pg_container_traffic_selection SET revision=revision+1,operation_id=$5,previous_operation_id=$6 WHERE '+where+' AND revision=$7 AND operation_id=$6',[...keys,target,previous,expected])).rowCount===1;
 }
}
