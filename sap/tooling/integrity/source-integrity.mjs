import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {verifyPackageMigrationDestination} from '../migration/package-migration-integrity.mjs';

const root=new URL('../../../',import.meta.url);
const bytes=path=>readFileSync(new URL(path,root));
const json=path=>JSON.parse(bytes(path));
const baseline=json('sap/docs/source-baseline.json');
export const verificationAdaptations=json('sap/docs/source-verification-adaptations.json').adaptations;
const adapted=new Map(verificationAdaptations.map(row=>[row.destination,row]));
const invariant=(condition,message)=>{if(!condition)throw Error(message);};
invariant(adapted.size===verificationAdaptations.length,'Duplicate verification input adaptation');
const gitBlob=content=>createHash('sha1').update('blob '+content.length+'\0').update(content).digest('hex');

// All source-verification entry points use the same byte checks. A reviewed
// verification input must match both the archived original and the pinned
// adaptation; this never changes the original source inventory or its hash.
export function verifySourceBytes(product,row,disposition){
 const content=bytes(row.destination),sha=gitBlob(content),change=adapted.get(row.destination);
 if(verifyPackageMigrationDestination(product,row,content))return true;
 if(!change){
  invariant(content.length===row.size&&sha===row.sha,'Source byte integrity failed: '+row.destination);
  return false;
 }
 const original=baseline.products.find(p=>p.id===product);
 invariant(row.state==='verification-input'&&disposition==='retain-verification-input'&&change.product===product&&change.source===row.source,'Only reviewed verification inputs can be adapted: '+row.destination);
 invariant(original&&change.originalSha===row.sha&&change.originalSize===row.size&&change.snapshotCommit===baseline.snapshotCommit&&change.snapshotPath===original.snapshot+row.source.slice(original.original.length),'Adaptation original provenance mismatch: '+row.destination);
 const archived=execFileSync('git',['show',change.snapshotCommit+':'+change.snapshotPath],{cwd:fileURLToPath(root),maxBuffer:10*1024*1024});
 invariant(archived.length===row.size&&gitBlob(archived)===row.sha,'Historical verification input missing: '+row.destination);
 invariant(content.length===change.adaptedSize&&sha===change.adaptedSha,'Adapted verification input mismatch: '+row.destination);
 invariant(bytes(row.source).equals(content),'Adapted verification fixture differs from original product: '+row.destination);
 return true;
}
