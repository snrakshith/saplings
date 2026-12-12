import type {PgPool} from './postgres-repository.js';
import type {WebsiteAwsInput,WebsiteAwsAction} from '../../flow/aws-website.js';
import type {WebsiteAwsJournal} from '../../flow/aws-website-journal.js';
const keys=(i:WebsiteAwsInput,a:WebsiteAwsAction)=>[i.scope.projectId,i.scope.tenantId,i.scope.environment,i.domain,i.operationId,a];
const where='project_id=$1 AND tenant_id=$2 AND environment=$3 AND domain=$4 AND operation_id=$5 AND action=$6';
export class PostgresWebsiteAwsJournal implements WebsiteAwsJournal{
 constructor(private readonly pool:PgPool){}
 async claim(i:WebsiteAwsInput,a:WebsiteAwsAction,fingerprint:string){
  return (await this.pool.query("INSERT INTO console_pg_website_aws_dispatch(project_id,tenant_id,environment,domain,operation_id,action,fingerprint,state) SELECT project_id,tenant_id,environment,domain,$5,$6,$7,'claimed' FROM console_pg_website_domains WHERE project_id=$1 AND tenant_id=$2 AND environment=$3 AND domain=$4 AND status='verified' ON CONFLICT DO NOTHING",[...keys(i,a),fingerprint])).rowCount===1;
 }
 async get(i:WebsiteAwsInput,a:WebsiteAwsAction){
  const r=(await this.pool.query('SELECT fingerprint,state,receipt FROM console_pg_website_aws_dispatch WHERE '+where,keys(i,a))).rows[0];
  return r?{fingerprint:String(r.fingerprint),state:String(r.state),receipt:r.receipt}:null;
 }
 async settle(i:WebsiteAwsInput,a:WebsiteAwsAction,fingerprint:string,receipt:unknown|null){
  return (await this.pool.query("UPDATE console_pg_website_aws_dispatch SET state=$8,receipt=$9::jsonb WHERE "+where+" AND fingerprint=$7 AND state='claimed'",[...keys(i,a),fingerprint,receipt===null?'unknown':'completed',receipt===null?null:JSON.stringify(receipt)])).rowCount===1;
 }
}
