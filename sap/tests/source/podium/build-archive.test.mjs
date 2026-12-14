import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,rm,symlink,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readBuildArchive,validateOfflineLockfile} from '../dist/server/flow/build-archive.js';
import {createOfflineFrameworkRunner} from '../dist/server/flow/offline-framework-runner.js';
const lock={lockfileVersion:3,packages:{'':{},'node_modules/vite':{resolved:'https://registry.npmjs.org/vite/-/vite-1.tgz',integrity:'sha512-'+'A'.repeat(86)+'=='}}};
test('offline npm dependencies require registry integrity',()=>{
 validateOfflineLockfile(lock);
 for(const resolved of ['file:../private','git+https://example.org/repo','https://evil.example.org/x.tgz'])assert.throws(()=>validateOfflineLockfile({...lock,packages:{'':{},'node_modules/vite':{...lock.packages['node_modules/vite'],resolved}}}));
 assert.throws(()=>validateOfflineLockfile({lockfileVersion:3,packages:{'':{},'node_modules/x':{link:true}}}));
});
test('rootless runner mock exercises exact argv and bounded archive parser, denies links',async()=>{
 const dir=await mkdtemp(join(await realpath(tmpdir()),'podium-archive-')),source=join(dir,'package.json'),lockfile=join(dir,'package-lock.json'),out=join(dir,'index.html');
 try{
 await writeFile(source,JSON.stringify({dependencies:{vite:'1'}}));await writeFile(lockfile,JSON.stringify(lock));await writeFile(out,'<h1>fixture</h1>');
 const tar=()=>execFileSync('tar',['--format=ustar','-C',dir,'-cf','-','index.html']);
 const archive=tar(),args=[];let closed=0,rootless=true;
 const runner=createOfflineFrameworkRunner({binary:'/usr/bin/podman',image:'example.org/runner@sha256:'+'a'.repeat(64),checkout:async()=>({directory:dir,commit:'a'.repeat(40),close:async()=>{closed++;}}),authorize:async()=>true,command:async(a)=>{args.push(a);return a[0]==='info'?Buffer.from(JSON.stringify({host:{security:{rootless}}})):a[0]==='run'?archive:Buffer.alloc(0);}});
 const input={scope:{projectId:'alpha',tenantId:'one',environment:'staging'},release:{plan:{framework:'vite',commit:'a'.repeat(40),root:'.',output:'dist',variables:{},secrets:{}}},signal:new AbortController().signal};
 const result=await runner.build(input);assert.equal(Buffer.from(result.files[0].data).toString(),'<h1>fixture</h1>');assert.equal(closed,1);
 const run=args.find(a=>a[0]==='run');for(const flag of ['--network=none','--read-only','--cap-drop=all','--pull=never','--http-proxy=false','--image-volume=ignore'])assert.ok(run.includes(flag));assert.ok(run.filter(x=>x.startsWith('type=bind')).every(x=>x.endsWith('ro=true')));
 assert.ok(run.some(x=>x.includes('npm ci --offline --ignore-scripts')));
 const stopped=new AbortController();stopped.abort();const before=args.length;
 await assert.rejects(runner.build({...input,signal:stopped.signal}));assert.equal(args.length,before);
 rootless=false;await assert.rejects(runner.build(input));
 await rm(out);await symlink('package.json',out);assert.throws(()=>readBuildArchive(tar()));
 const damaged=Buffer.from(archive);damaged[0]^=1;assert.throws(()=>readBuildArchive(damaged));
 }finally{await rm(dir,{recursive:true,force:true});}
});
