import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../apps/api/dist/app.js';
import {pool} from '../apps/api/dist/db.js';
import {once} from 'node:events';

test('one listener retains infrastructure and platform service route contracts',async()=>{
  process.env.ADMIN_TOKEN='local-test-only';
  const server=createApp().listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const request=async(path,init)=>{const r=await fetch(base+path,init);return [r.status,await r.json()];};
  try{
    assert.deepEqual(await request('/health'),[200,{ok:true,status:'ok'}]);
    for(const path of ['/v1/catalog','/v1/resources','/v1/operations','/v1/audit'])assert.deepEqual(await request(path),[401,{error:'unauthorized'}]);
    for(const path of ['/v1/identity/me','/v1/documents','/v1/audit/events','/v1/audit/export','/v1/gateway/keys','/v1/gateway/routes'])assert.deepEqual(await request(path),[401,{error:'missing_token'}]);
    const [status,catalog]=await request('/v1/catalog',{headers:{authorization:'Bearer local-test-only'}});
    assert.equal(status,200);assert.equal(catalog.length,12);
    const [invalid,body]=await request('/v1/identity/login',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
    assert.equal(invalid,400);assert.equal(body.error,'validation_failed');
  }finally{await new Promise(resolve=>server.close(resolve));await pool.end();}
});
