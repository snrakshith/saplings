import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
test('Martin has direct API and UI workspaces without the obsolete wrapper',()=>{
 const manifest=JSON.parse(read('package.json'));
 assert.deepEqual(manifest.workspaces,['api','ui','packages/*']);
 for(const p of ['api/package.json','ui/package.json','api/src/schema.ts','ui/src/main.tsx','workflows/package.json','k8s-helm-starter-kit/README.md'])assert.ok(existsSync(new URL(p,root)),p);
 assert.ok(!existsSync(new URL('apps',root)));
 assert.ok(!existsSync(new URL('sapling-cloud',root)));
 assert.equal(JSON.parse(read('api/package.json')).name,'@sapling/api');
 assert.equal(JSON.parse(read('ui/package.json')).name,'@sapling/console');
 assert.equal(manifest.scripts['dev:console'],'npm run dev:ui');
});
test('environment configuration resolves the same Martin root from source and dist',()=>{
 const cases=[['api/src/env.ts','api/src/env.ts','.env'],['api/src/env.ts','api/dist/env.js','.env'],['api/drizzle.config.ts','api/drizzle.config.ts','.env'],['ui/vite.config.ts','ui/vite.config.ts','']];
 for(const [source,location,target] of cases){
  const relative=read(source).match(/new URL\('([^']+)',import\.meta\.url\)/)?.[1];
  assert.ok(relative,source);
  assert.equal(fileURLToPath(new URL(relative,new URL(location,root))),fileURLToPath(new URL(target,root)));
 }
 assert.ok(read('tests/routes.test.mjs').includes("from '../api/dist/app.js'"));
});
