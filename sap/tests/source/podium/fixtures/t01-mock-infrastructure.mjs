// Test-only, durable mock provider. Never import from production composition.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const domains={mobile:'flow',container:'flow',database:'altair','scheduled-job':'altair',backup:'altair',restore:'altair',resize:'altair',rotate:'altair',delete:'altair'};
const sameScope=(a,b)=>a.projectId===b.projectId&&a.tenantId===b.tenantId&&a.environment===b.environment;
const key=(s,id)=>JSON.stringify([s.projectId,s.tenantId,s.environment,id]);
const digest=op=>createHash('sha256').update(JSON.stringify(op.plan)).digest('hex');
export function createT01MockInfrastructure(path,scope){
 if(!['test','development'].includes(scope.environment))throw Error('Fixture scope must be test or development.');
 const bound={...scope},db=new DatabaseSync(path);
 db.exec("CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY,domain TEXT NOT NULL,kind TEXT NOT NULL,digest TEXT NOT NULL,fence TEXT NOT NULL,at INTEGER NOT NULL) STRICT");
 const read=(s,op)=>sameScope(s,bound)?db.prepare('SELECT * FROM receipts WHERE id=?').get(key(s,op.id)):undefined;
 const authorized=(s,op)=>sameScope(s,bound)&&Object.hasOwn(domains,op.plan.kind)&&!!op.approvedBy&&op.approvedBy!==op.requestedBy;
 let uncertain=false;
 const driver={
  async authorize(s,op){return authorized(s,op);},
  async execute({scope:s,operation:op,fence,signal}){
   if(!authorized(s,op)||signal.aborted||typeof fence!=='string'||!fence)return 'rejected-before-write';
   const prior=read(s,op);
   if(prior)return prior.digest===digest(op)&&prior.fence===fence?'submitted':'unknown';
   db.prepare('INSERT INTO receipts VALUES(?,?,?,?,?,?)').run(key(s,op.id),domains[op.plan.kind],op.plan.kind,digest(op),fence,Date.now());
   return 'submitted';
  },
  async observe({scope:s,operation:op,signal}){
   const receipt=read(s,op);
   return !uncertain&&!signal.aborted&&authorized(s,op)&&receipt?.digest===digest(op)?'verified':'unknown';
  }
 };
 return {
  driver,
  setObservationUnavailable(value){uncertain=Boolean(value);},
  async observations(s,domain,signal){
   if(!sameScope(s,bound)||signal.aborted||uncertain)throw Error('Fixture observation unavailable.');
   const resources=db.prepare('SELECT id,kind FROM receipts WHERE domain=? AND kind IN (\'container\',\'mobile\',\'database\',\'scheduled-job\') ORDER BY id').all(domain).filter(row=>{
    const [projectId,tenantId,environment]=JSON.parse(row.id);
    return sameScope({projectId,tenantId,environment},bound);
   }).map(row=>({operationId:JSON.parse(row.id)[3],kind:row.kind,state:'ready'}));
   return {scope:{...bound},domain,mode:'fixture',observedAt:Date.now(),resources};
  },
  async diagnostics(s,op,signal){
   const receipt=read(s,op);
   if(!receipt||signal.aborted||receipt.digest!==digest(op))throw Error('Fixture diagnostic unavailable.');
   return {scope:{...bound},operationId:op.id,revision:op.revision,mode:'fixture',observedAt:Date.now(),events:[{sequence:1,at:receipt.at,code:'deployment-submitted'}]};
  },
  reconciliation:{async authorize(s,op,actor){return authorized(s,op)&&actor!==op.requestedBy;},async observe(s,op,signal){return await driver.observe({scope:s,operation:op,signal})==='verified'?'verified-success':'unknown';}},
  count(){return db.prepare('SELECT count(*) AS n FROM receipts').get().n;},
  close(){db.close();}
 };
}
