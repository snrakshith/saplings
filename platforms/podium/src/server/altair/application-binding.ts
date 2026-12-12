import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {validSecretReference} from '../delivery/secret-bindings.js';
export type DatabaseCredentialReceipt={resourceId:string;reference:string;version:number;expiresAt:number};
export type DatabaseBinding={applicationId:string;resourceId:string;credentialReference:string;credentialVersion:number};
type CredentialPort={
 authorize(scope:RuntimeScope,resource:RuntimeOperation,applicationId:string):Promise<boolean>;
 /** Host must verify application ownership within the exact scope and use a durable issuance key. */
 issue(scope:RuntimeScope,resourceId:string,applicationId:string,requestKey:string,signal:AbortSignal):Promise<DatabaseCredentialReceipt>;
};
const id=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
export async function issueDatabaseCredential(port:CredentialPort,scope:RuntimeScope,resource:RuntimeOperation,applicationId:string,requestKey:string,signal:AbortSignal){
 if(resource.plan.kind!=='database'||resource.status!=='succeeded'||!id.test(applicationId)||!/^[a-zA-Z0-9_-]{16,100}$/.test(requestKey)||signal.aborted||!await port.authorize(scope,resource,applicationId))throw Error('Credential issuance denied.');
 const r=await port.issue(scope,resource.id,applicationId,requestKey,signal);
 if(r.resourceId!==resource.id||!validSecretReference(r.reference)||!Number.isSafeInteger(r.version)||r.version<1||!Number.isSafeInteger(r.expiresAt)||r.expiresAt<=Date.now()||signal.aborted||!await port.authorize(scope,resource,applicationId)||signal.aborted)throw Error('Credential receipt unavailable.');
 return {resourceId:r.resourceId,reference:r.reference,version:r.version,expiresAt:r.expiresAt};
}
export async function bindDatabaseApplication(port:{authorize(scope:RuntimeScope,resource:RuntimeOperation,applicationId:string):Promise<boolean>;verify(scope:RuntimeScope,applicationId:string,receipt:DatabaseCredentialReceipt):Promise<boolean>;compareAndSet(scope:RuntimeScope,binding:DatabaseBinding,expectedRevision:number):Promise<boolean>},scope:RuntimeScope,resource:RuntimeOperation,applicationId:string,receipt:DatabaseCredentialReceipt,expectedRevision:number,signal:AbortSignal){
 if(resource.plan.kind!=='database'||resource.status!=='succeeded'||!id.test(applicationId)||receipt.resourceId!==resource.id||!validSecretReference(receipt.reference)||!Number.isSafeInteger(receipt.version)||receipt.version<1||!Number.isSafeInteger(receipt.expiresAt)||receipt.expiresAt<=Date.now()||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||signal.aborted||!await port.authorize(scope,resource,applicationId)||!await port.verify(scope,applicationId,receipt)||signal.aborted||!await port.authorize(scope,resource,applicationId)||signal.aborted)throw Error('Application binding denied.');
 const binding={applicationId,resourceId:resource.id,credentialReference:receipt.reference,credentialVersion:receipt.version};
 if(!await port.compareAndSet(scope,binding,expectedRevision))throw Error('Application binding revision conflict.');
 return binding;
}
