import {createHash} from 'node:crypto';
/** Shared deterministic fixture receipt. This never asserts external delivery. */
export type FixtureProviderBinding={tenantId:string;scope:string;operationId:string;providerId:string;providerRevision:number;payloadSha256:string};
export function fixtureProviderReceipt(input:FixtureProviderBinding){
 const values=[input.tenantId,input.scope,input.operationId,input.providerId];
 if(values.some(v=>typeof v!=='string'||!v||v.length>512)||!Number.isSafeInteger(input.providerRevision)||input.providerRevision<1||!/^[a-f0-9]{64}$/.test(input.payloadSha256))throw Error('invalid_fixture_provider_binding');
 return {mode:'fixture' as const,providerVerified:false,bindingSha256:createHash('sha256').update(JSON.stringify([...values,input.providerRevision,input.payloadSha256])).digest('hex')};
}
