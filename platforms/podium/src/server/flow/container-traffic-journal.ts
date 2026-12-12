import type {DatabaseSync} from 'node:sqlite';
import type {RuntimeScope} from '../../shared/runtime-operations.js';
import type {TrafficPromotionPort,TrafficSelection} from './traffic-promotion.js';

const schema=`
CREATE TABLE IF NOT EXISTS podium_container_traffic_selection(
 project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,
 environment TEXT NOT NULL CHECK(environment IN ('development','staging','production','test')),
 service TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
 operation_id TEXT NOT NULL,previous_operation_id TEXT,
 PRIMARY KEY(project_id,tenant_id,environment,service),
 FOREIGN KEY(project_id,tenant_id) REFERENCES tenants(project_id,id),
 CHECK(previous_operation_id IS NULL OR previous_operation_id<>operation_id)
) STRICT;
`;
export const trafficSelectionKey=(scope:RuntimeScope,service:string)=>{
 if(!/^[a-z0-9][a-z0-9-]{0,39}$/.test(scope.projectId)||
 !/^[a-zA-Z0-9_.:-]{1,128}$/.test(scope.tenantId)||
 !['development','staging','production','test'].includes(scope.environment)||
 !/^[a-z][a-z0-9-]{0,39}$/.test(service))throw Error('Invalid traffic selection scope.');
 return [scope.projectId,scope.tenantId,scope.environment,service] as const;
};
export const validTrafficOperationId=(id:string)=>typeof id==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(id);
const where='project_id=? AND tenant_id=? AND environment=? AND service=?';

/** Durable desired selection only. This does not configure or attest provider traffic.
 * Host must resolve operation identity, membership and health through authoritative scoped reads.
 * Each compare-and-set is one SQLite statement, with no read/write race. */
export class SqliteContainerTrafficSelection{
 constructor(private readonly db:DatabaseSync){db.exec('PRAGMA foreign_keys=ON');db.exec(schema);}
 get(scope:RuntimeScope,service:string):TrafficSelection|null{
  const row=this.db.prepare('SELECT revision,operation_id,previous_operation_id FROM podium_container_traffic_selection WHERE '+where).get(...trafficSelectionKey(scope,service));
  return row?{revision:Number(row.revision),operationId:String(row.operation_id),previousOperationId:row.previous_operation_id===null?null:String(row.previous_operation_id)}:null;
 }
 select(scope:RuntimeScope,service:string,expected:number,target:string,previous:string|null):boolean{
  const keys=trafficSelectionKey(scope,service);
  if(!Number.isSafeInteger(expected)||expected<0||expected>=Number.MAX_SAFE_INTEGER||!validTrafficOperationId(target)||
   (previous!==null&&(!validTrafficOperationId(previous)||previous===target)))return false;
  if(expected===0){
   if(previous!==null)return false;
   return this.db.prepare('INSERT INTO podium_container_traffic_selection(project_id,tenant_id,environment,service,revision,operation_id,previous_operation_id) VALUES(?,?,?,?,1,?,NULL) ON CONFLICT DO NOTHING').run(...keys,target).changes===1;
  }
  if(previous===null)return false;
  return this.db.prepare('UPDATE podium_container_traffic_selection SET revision=revision+1,operation_id=?,previous_operation_id=? WHERE '+where+' AND revision=? AND operation_id=?').run(target,previous,...keys,expected,previous).changes===1;
 }
}

/** Compose existing promotion checks with the durable desired-selection CAS.
 * Deliberately opt-in; provider dispatch, reconciliation and Postgres parity remain separate. */
export type TrafficSelectionStore={
 get(scope:RuntimeScope,service:string):TrafficSelection|null|Promise<TrafficSelection|null>;
 select(scope:RuntimeScope,service:string,expected:number,target:string,previous:string|null):boolean|Promise<boolean>;
};
export function journaledTrafficPromotionPort(
 journal:TrafficSelectionStore,
 host:Pick<TrafficPromotionPort,'authorize'|'observeHealthy'>
):TrafficPromotionPort{
 return {
  async get(scope,service){return journal.get(scope,service);},
  async authorize(scope,target,actor){return host.authorize(scope,target,actor);},
  async observeHealthy(scope,target,signal){return host.observeHealthy(scope,target,signal);},
  async select(scope,service,expected,target,previous){return journal.select(scope,service,expected,target,previous);}
 };
}
