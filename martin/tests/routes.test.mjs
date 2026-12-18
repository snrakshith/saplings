import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../api/dist/app.js';
import {pool} from '../api/dist/db.js';
import {once} from 'node:events';

test('one listener retains infrastructure and platform service route contracts',async()=>{
  process.env.ADMIN_TOKEN='local-test-only';
  process.env.CONSOLE_ORIGIN='https://console.example.test';
  process.env.CORS_ORIGIN='https://service.example.test';
  const server=createApp().listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const request=async(path,init)=>{const r=await fetch(base+path,init);return [r.status,await r.json()];};
  try{
    assert.deepEqual(await request('/health'),[200,{ok:true,status:'ok'}]);
    const control=await fetch(base+'/v1/catalog',{headers:{origin:'https://console.example.test','x-request-id':'forged'}});
    assert.equal(control.status,401);assert.equal(control.headers.get('access-control-allow-origin'),'https://console.example.test');
    assert.equal(control.headers.get('cache-control'),'no-store');assert.notEqual(control.headers.get('x-request-id'),'forged');
    const service=await fetch(base+'/v1/identity/me',{headers:{origin:'https://service.example.test'}});
    assert.equal(service.status,401);assert.equal(service.headers.get('access-control-allow-origin'),'https://service.example.test');
    const wrong=await fetch(base+'/v1/identity/me',{headers:{origin:'https://console.example.test'}});
    assert.equal(wrong.headers.get('access-control-allow-origin'),null);

    for(const path of ['/v1/catalog','/v1/resources','/v1/operations','/v1/audit'])assert.deepEqual(await request(path),[401,{error:'unauthorized'}]);
    for(const path of ['/v1/identity/me','/v1/documents','/v1/audit/events','/v1/audit/export','/v1/gateway/keys','/v1/gateway/routes'])assert.deepEqual(await request(path),[401,{error:'missing_token'}]);
    const [status,catalog]=await request('/v1/catalog',{headers:{authorization:'Bearer local-test-only'}});
    assert.equal(status,200);assert.equal(catalog.length,12);
    const [invalid,body]=await request('/v1/identity/login',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
    assert.equal(invalid,400);assert.equal(body.error,'validation_failed');
  }finally{await new Promise(resolve=>server.close(resolve));await pool.end();}
});
