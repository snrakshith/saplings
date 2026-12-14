// Preserved original contract regression; legacy architecture assertions are reference evidence only.
import test from 'node:test';
import assert from 'node:assert/strict';
import identity from '../server/modules/siza/_source/shared/workspace-identity.cjs';
const actor={sub:'00000000-0000-4000-8000-000000000001',org:'00000000-0000-4000-8000-000000000002',role:'admin',grants:{cms:'write'},enabledDomains:['cms']};
test('membership claim validation rejects malformed provider responses',()=>{assert.equal(identity.validMembership(actor),true);for(const patch of [{grants:null},{grants:[]},{grants:{cms:true}},{enabledDomains:'cms'},{role:'superuser'},{org:'not-a-uuid'}])assert.equal(identity.validMembership({...actor,...patch}),false);});
test('disabled domain and malformed provider grants fail closed',async()=>{for(const a of [{...actor,enabledDomains:[]},{...actor,grants:[]}])await assert.rejects(identity.resolveWorkspaceActor('Bearer test','cms','read',async()=>({ok:true,json:async()=>a})),{status:403});});
