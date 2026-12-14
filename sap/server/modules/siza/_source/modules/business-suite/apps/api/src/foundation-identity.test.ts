import test from 'node:test';
import assert from 'node:assert/strict';
import {makeIdentityVerifier} from './foundation-identity.js';
const issuer='https://identity.example.invalid',aud='siza',sub='11111111-1111-4111-8111-111111111111',org='22222222-2222-4222-8222-222222222222';
const env={NODE_ENV:'production',SIZA_IDENTITY_ISSUER:issuer,SIZA_IDENTITY_AUDIENCE:aud,SIZA_IDENTITY_INTROSPECTION_URL:issuer+'/introspect',SIZA_IDENTITY_CLIENT_ID:'introspector',SIZA_IDENTITY_CLIENT_SECRET:'test-only'};
const claims={active:true,sub,iss:issuer,aud:[aud],client_id:aud,exp:Math.floor(Date.now()/1000)+60,token_type:'Bearer',organization_memberships:[{id:org}]};
test('delegated live introspection checks exact audience and current membership',async()=>{
 const verify=makeIdentityVerifier(env,async()=>new Response(JSON.stringify(claims)));
 assert.deepEqual(await verify('token'),{sub,memberships:[org]});
 for(const bad of [{active:false},{aud:['wrong']},{token_type:'refresh_token'},{organization_memberships:undefined},{exp:1}]){
  await assert.rejects(makeIdentityVerifier(env,async()=>new Response(JSON.stringify({...claims,...bad})))('token'));
 }
 assert.throws(()=>makeIdentityVerifier({...env,SIZA_IDENTITY_INTROSPECTION_URL:'http://example.invalid/introspect'}));
 assert.throws(()=>makeIdentityVerifier({NODE_ENV:'production',JWT_SECRET:'x'.repeat(40),SIZA_ALLOW_LOCAL_IDENTITY:'1',SIZA_IDENTITY_ISSUER:issuer,SIZA_IDENTITY_AUDIENCE:aud}));
});
