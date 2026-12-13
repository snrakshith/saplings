import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createSkopeoRegistry} from '../dist/server/flow/container-registry.js';
const repo='registry.example.org/alpha/app',tag='build-00000000-0000-0000-0000-000000000001';
const signal=new AbortController().signal;
const manifest=Buffer.from(JSON.stringify({schemaVersion:2,mediaType:'application/vnd.oci.image.manifest.v1+json',config:{digest:'sha256:'+'a'.repeat(64),size:100},layers:[]}));
const hash=createHash('sha256').update(manifest).digest('hex');
test('Skopeo verifies archive digest, preserved tag and remote immutable digest',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'registry-fixture-'));
 try{
  const archive=join(dir,'image.tar');await writeFile(archive,'fixture');
  const calls=[];
  const registry=createSkopeoRegistry({binary:'/usr/bin/skopeo',authFile:'/reviewed/auth.json',repositories:[repo],async command(args){calls.push(args);return args[0]==='inspect'?manifest:Buffer.alloc(0);}});
  assert.equal(await registry.digest(archive,signal),hash);
  await registry.publish(archive,repo,tag,signal);
  assert.equal(await registry.observe(repo+'@sha256:'+hash,signal),hash);
  assert.equal(calls.filter(a=>a[0]==='copy').length,1);
  assert.ok(calls.some(a=>a[0]==='copy'&&a.includes('--preserve-digests')&&a.includes('--dest-tls-verify=true')));
  assert.ok(calls.some(a=>a[0]==='inspect'&&a.at(-1)==='docker://'+repo+':'+tag&&a.includes('--tls-verify=true')));
  await assert.rejects(registry.publish(archive,'registry.example.org/foreign/app',tag,signal));
  await assert.rejects(registry.publish(archive,repo,'latest',signal));
  assert.equal(calls.filter(a=>a[0]==='copy').length,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('tag pointing to another valid manifest cannot settle publication',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'registry-mismatch-'));
 try{
  const archive=join(dir,'image.tar');await writeFile(archive,'fixture');
  const foreign=Buffer.from(JSON.stringify({...JSON.parse(manifest.toString()),layers:[{digest:'sha256:'+'b'.repeat(64),size:123}]}));
  const registry=createSkopeoRegistry({binary:'/usr/bin/skopeo',authFile:'/reviewed/auth.json',repositories:[repo],async command(args){return args.at(-1)==='docker://'+repo+':'+tag?foreign:manifest;}});
  await assert.rejects(registry.publish(archive,repo,tag,signal),/tag digest mismatch/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
