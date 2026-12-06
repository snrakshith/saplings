import assert from 'node:assert/strict';
import {test} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {nativeAdapterProbe} from '../console/src/server/adapter-probe-native.ts';
const scope={project:'project',tenant:'tenant',environment:'development'},signal=new AbortController().signal;
test('real SQLite read-only health requires exact tenant binding and existing schema',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'saplings-adapter-')),path=join(dir,'store.sqlite'),db=new DatabaseSync(path);
 try{db.exec('CREATE TABLE sapling_records(tenant_id TEXT NOT NULL,collection TEXT NOT NULL,id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(tenant_id,collection,id))');db.close();
 const bindings={filename:'env:SAPLINGS_ADAPTER_DB'},probe=nativeAdapterProbe([{...scope,adapter:'sqlite',bindings}],{SAPLINGS_ADAPTER_DB:path});
 assert.equal(await probe.resolve(scope,'sqlite',bindings,signal),true);
 assert.equal(await probe.probe(scope,'sqlite',bindings,signal),'healthy');
 assert.equal(await probe.probe({...scope,tenant:'foreign'},'sqlite',bindings,signal),'unauthorized');
 assert.equal(await probe.resolve(scope,'sqlite',{filename:'env:SAPLINGS_ADAPTER_OTHER'},signal),false);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('Resend uses fixed read-only endpoint, checks sender-domain evidence and never sends mail',async()=>{
 const bindings={apiKey:'env:SAPLINGS_ADAPTER_RESEND_KEY',from:'env:SAPLINGS_ADAPTER_RESEND_FROM',authorize:'host:tenant-notification-authorizer'};
 let status='verified',calls=0;const p=nativeAdapterProbe([{...scope,adapter:'resend',bindings}],{SAPLINGS_ADAPTER_RESEND_KEY:'x'.repeat(32),SAPLINGS_ADAPTER_RESEND_FROM:'sender@example.invalid'},async(url,opts)=>{calls++;assert.equal(url,'https://api.resend.com/domains');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');return Response.json({data:[{name:'example.invalid',status}]});});
 assert.equal(await p.probe(scope,'resend',bindings,signal),'healthy');status='pending';assert.equal(await p.probe(scope,'resend',bindings,signal),'unavailable');
 assert.equal(await p.probe(scope,'resend',{...bindings,from:'env:SAPLINGS_ADAPTER_FOREIGN'},signal),'unauthorized');assert.equal(calls,2);
});
