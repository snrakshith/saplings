import test from 'node:test';
import assert from 'node:assert/strict';
import {enabledForEvent,type BillingEvent} from './foundation-subscription.js';
const event:BillingEvent={eventId:'11111111-1111-4111-8111-111111111111',organizationId:'22222222-2222-4222-8222-222222222222',revision:1,planKey:'pro',state:'active'};
test('SDK plan policy gates active, trial, grace and suspended subscriptions',()=>{const plans={pro:['cms','support','cms']};for(const state of ['trial','active','grace'] as const)assert.deepEqual(enabledForEvent({...event,state},plans),['cms','support']);for(const state of ['suspended','canceled'] as const)assert.deepEqual(enabledForEvent({...event,state},plans),[]);assert.throws(()=>enabledForEvent({...event,planKey:'constructor'},plans));});
