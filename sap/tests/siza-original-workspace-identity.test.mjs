// Preserved original contract regression; legacy architecture assertions are reference evidence only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveWorkspaceActor,mayAccess} from '../server/modules/siza/_source/shared/workspace-identity.cjs';
const actor={sub:'11111111-1111-4111-8111-111111111111',org:'22222222-2222-4222-8222-222222222222',role:'editor',grants:{forms:'read',lms:'write'}};
const fetchActor=a=>async(url,options)=>{assert.equal(url,'http://127.0.0.1:5108/api/me');assert.equal(options.redirect,'error');return new Response(JSON.stringify(a));};
test('shared service identity defaults to deny and cannot elevate viewer roles',async()=>{
 assert.equal((await resolveWorkspaceActor('Bearer token','lms','write',fetchActor(actor))).org,actor.org);
 for(const [domain,action] of [['forms','write'],['cms','read']])await assert.rejects(resolveWorkspaceActor('Bearer token',domain,action,fetchActor(actor)),{status:403});
 assert.equal(mayAccess({...actor,role:'viewer'},'lms','write'),false);
 await assert.rejects(resolveWorkspaceActor('Bearer token','lms','read',fetchActor({...actor,org:'forged'})),{status:403});
 await assert.rejects(resolveWorkspaceActor(undefined,'lms','read',fetchActor(actor)),{status:401});
 await assert.rejects(resolveWorkspaceActor('Bearer token','lms','read',async()=>{throw Error('offline');}),{status:503});
 await assert.rejects(resolveWorkspaceActor('Bearer token','lms','read',async()=>new Response('',{status:401})),{status:401});
});
