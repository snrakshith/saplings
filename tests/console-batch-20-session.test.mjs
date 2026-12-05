import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'vitest';
import { ConsoleStore } from '../console/src/server/store.ts';
import { browserAuthentication } from '../console/src/server/browser-auth.ts';
import { createConsoleApp } from '../console/src/server/app.ts';

test('two Console instances share one-time login and deny revoked cookies across both instances', async () => {
  const dir = mkdtempSync(join(tmpdir(),'console-two-'));
  const path = join(dir,'console.sqlite');
  const a = new ConsoleStore(path); const b = new ConsoleStore(path);
  let first; let second; let replica = 0;
  const edge = createServer((req,res) => (replica === 0 ? first : second)(req,res));
  edge.listen(0,'127.0.0.1'); await once(edge,'listening');
  const origin = 'http://127.0.0.1:' + edge.address().port;
  const key = randomBytes(32);
  const bearer = 'provider-fixture-access-token-123456';
  const verify = async header => header === 'Bearer ' + bearer ? { id:'sso:operator',role:'viewer',projects:['portal'] } : undefined;
  const settings = { authorizationEndpoint:'https://identity.example/authorize',tokenEndpoint:'https://identity.example/token',clientId:'console',redirectUri:origin+'/auth/callback' };
  const build = store => createConsoleApp({ store,token:'browser-test-local-admin-token-123456789',enterprise:verify,browser:browserAuthentication(settings,verify,async () => Response.json({access_token:bearer,token_type:'Bearer',expires_in:300}),Date.now,store.browserState(key,origin)) });
  first = build(a); second = build(b);
  const request = (path, options={}) => fetch(origin+path,{redirect:'manual',...options});
  try {
    const login = await request('/auth/login');
    assert.equal(login.status,303);
    const pending = login.headers.getSetCookie()[0].split(';')[0];
    const state = new URL(login.headers.get('location')).searchParams.get('state');
    replica = 1;
    const callback = await request('/auth/callback?code=fixture&state='+state,{headers:{cookie:pending}});
    assert.equal(callback.status,303);
    const session = callback.headers.getSetCookie().find(item=>item.startsWith('saplings-console-session=')).split(';')[0];
    const headers = {cookie:session,'x-saplings-console-session':'1'};
    replica = 0;
    assert.equal((await request('/api/session',{headers})).status,200);
    replica = 1;
    assert.equal((await request('/api/session',{headers})).status,200);
    assert.equal((await request('/auth/logout',{method:'POST',headers})).status,200);
    assert.equal((await request('/api/session',{headers})).status,401);
    replica = 0;
    assert.equal((await request('/api/session',{headers})).status,401);
  } finally { await new Promise(resolve=>edge.close(resolve)); a.close(); b.close(); rmSync(dir,{recursive:true,force:true}); }
});
