import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const hash = data => createHash('sha256').update(data).digest('hex');
export function validateDeliverySbom(raw, expectedDigest, commit) {
  if (!Buffer.isBuffer(raw) || !raw.length || raw.length > 64*1024*1024 ||
      !/^[a-f0-9]{64}$/.test(expectedDigest) || hash(raw) !== expectedDigest ||
      !/^[a-f0-9]{40}$/.test(commit)) throw Error('Invalid SBOM identity');
  const doc = JSON.parse(raw.toString('utf8'));
  if (doc.bomFormat !== 'CycloneDX' || doc.specVersion !== '1.6' ||
      !Array.isArray(doc.metadata?.properties) || !Array.isArray(doc.components) ||
      !Array.isArray(doc.dependencies) || doc.components.length > 100000 ||
      doc.dependencies.length !== doc.components.length+1) throw Error('Invalid SBOM graph');
  const props = new Map(doc.metadata.properties.map(p=>[p.name,p.value]));
  if (props.size !== doc.metadata.properties.length || props.get('saplings:git:commit') !== commit ||
      props.get('saplings:sbom:scope') !== 'installed-production-npm-graph') throw Error('SBOM scope mismatch');
  const refs = new Set();
  const root = doc.metadata.component?.['bom-ref'];
  for (const c of [doc.metadata.component,...doc.components]) {
    const ref=c?.['bom-ref'];
    if (typeof ref!=='string' || !ref.startsWith('pkg:npm/') || ref!==c.purl || refs.has(ref) ||
        typeof c.name!=='string' || !c.name || typeof c.version!=='string' || !c.version) throw Error('Invalid component identity');
    refs.add(ref);
  }
  const edges = new Map();
  let edgeCount=0;
  for (const d of doc.dependencies) {
    if (!refs.has(d.ref) || edges.has(d.ref) || !Array.isArray(d.dependsOn) ||
        d.dependsOn.some(ref=>!refs.has(ref)) || new Set(d.dependsOn).size!==d.dependsOn.length ||
        (edgeCount+=d.dependsOn.length)>1000000) throw Error('Invalid dependency references');
    edges.set(d.ref,d.dependsOn);
  }
  const reachable=new Set([root]), queue=[root];
  for(let i=0;i<queue.length;i++) for(const next of edges.get(queue[i])??[]) {
    if(!reachable.has(next)){reachable.add(next);queue.push(next);}
  }
  if(reachable.size!==refs.size) throw Error('Unreachable SBOM component');
  return {schema:'saplings-pfa-sbom-validation-v1',commit,sha256:expectedDigest,components:doc.components.length,edges:edgeCount,scope:'installed-production-npm-graph'};
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const p='quality-results/podium-delivery-sbom.json';
    if(statSync(p).size>64*1024*1024 || statSync(p+'.sha256').size>128) throw Error('Oversized SBOM');
    const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',timeout:5000}).trim();
    console.log(JSON.stringify(validateDeliverySbom(readFileSync(p),readFileSync(p+'.sha256','utf8').trim(),commit)));
  } catch { console.error('Podium dependency SBOM failed validation.');process.exitCode=1; }
}
