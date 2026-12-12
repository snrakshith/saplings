import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildDeliverySbom } from '../../../../../scripts/podium-delivery-sbom.mjs';
import { validateDeliverySbom } from './sbom-gate.mjs';
const commit='a'.repeat(40);
const tree=[{name:'@saplings/console',version:'1.0.0',dependencies:{foo:{name:'foo',version:'2.0.0',dependencies:{bar:{name:'bar',version:'3.0.0'}}}}}];
function verify(doc,sha,expected=commit){
 const raw=Buffer.from(JSON.stringify(doc));
 return validateDeliverySbom(raw,sha??createHash('sha256').update(raw).digest('hex'),expected);
}
test('validates generated dependency graph and binds it to checkout and bytes',()=>{
 const doc=buildDeliverySbom(tree,commit);
 assert.equal(verify(doc).components,2);
 assert.throws(()=>verify(doc,'b'.repeat(64)));
 assert.throws(()=>verify(doc,undefined,'c'.repeat(40)));
});
test('rejects missing, duplicate, dangling and disconnected graph entries',()=>{
 for(const mutate of [
  d=>d.dependencies.pop(),
  d=>d.components.push(d.components[0]),
  d=>d.dependencies[0].dependsOn.push('pkg:npm/missing@1'),
  d=>d.dependencies.find(x=>x.ref===d.metadata.component['bom-ref']).dependsOn=[],
 ]){
  const doc=buildDeliverySbom(tree,commit);
  mutate(doc);
  assert.throws(()=>verify(doc));
 }
});
