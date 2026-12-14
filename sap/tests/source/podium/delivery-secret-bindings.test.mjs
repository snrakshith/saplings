import test from 'node:test';
import assert from 'node:assert/strict';
import {createDeliverySecretBindings,validSecretReference} from '../dist/server/delivery/secret-bindings.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},reference='secret:github/key',signal=new AbortController().signal;
test('secret resolution is scoped, purpose-bound, redacted and short-lived',async()=>{
 let calls=0,allowed=true,seen;
 const secret=createDeliverySecretBindings({bindings:[{scope,purpose:'github-app-key',reference,providerName:'trusted-key'}],provider:{async read(name){calls++;assert.equal(name,'trusted-key');return 'fixture-secret';}},authorize:async()=>allowed});
 assert.equal(validSecretReference('secret:github/../key'),false);
 await assert.rejects(secret.use({...scope,tenantId:'two'},'github-app-key',reference,signal,async()=>{}));
 await assert.rejects(secret.use(scope,'mobile-signing',reference,signal,async()=>{}));
 await assert.rejects(secret.use(scope,'github-app-key','secret:github/other',signal,async()=>{}));
 assert.equal(calls,0);
 assert.equal(await secret.use(scope,'github-app-key',reference,signal,async bytes=>{seen=bytes;return Buffer.from(bytes).toString();}),'fixture-secret');
 assert.ok(seen.every(b=>b===0));
 allowed=false;await assert.rejects(secret.use(scope,'github-app-key',reference,signal,async()=>{}));
 assert.equal(calls,1);
 allowed=true;
 await assert.rejects(secret.use(scope,'github-app-key',reference,signal,async()=>{throw Error('fixture-secret');}),e=>!e.message.includes('fixture-secret'));
});
