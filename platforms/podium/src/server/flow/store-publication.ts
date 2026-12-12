import type {NativeMobileHost} from './mobile-driver.js';
import type {RuntimeOperation,RuntimeScope} from '../../shared/runtime-operations.js';
type PublishInput=Parameters<NativeMobileHost['publish']>[0];
export type StorePublicationPort={
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 /** Verify the operation's current lease and exact scoped app binding. */
 alive(input:PublishInput):Promise<boolean>;
 dispatch(input:PublishInput,write:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>;
 upload(input:PublishInput,identity:string):Promise<void>;
};
const appId=/^[a-zA-Z][a-zA-Z0-9_-]*(?:\.[a-zA-Z][a-zA-Z0-9_-]*)+$/;
function publisher(platform:'android'|'ios',port:StorePublicationPort):NativeMobileHost['publish']{
 return async input=>{
  const {scope,operation:op,artifact,build,signal}=input,s=op.plan.spec;
  const identity=platform==='android'?s.androidApplicationId:s.iosBundleId;
  const authorized=async()=>!signal.aborted&&await port.authorize(scope,op)&&await port.alive(input)&&!signal.aborted;
  if(op.plan.kind!=='mobile'||s.releaseKind!=='native'||s.platform!==platform||op.status!=='running'||!op.approvedBy||op.approvedBy===op.requestedBy||typeof identity!=='string'||identity.length>150||!appId.test(identity)||build.commit!==s.commit||build.runner!==(platform==='android'?'linux':'macos')||artifact.format!==(platform==='android'?'aab':'ipa')||!/^[a-f0-9]{64}$/.test(artifact.sha256)||!await authorized())return 'rejected-before-write';
  return port.dispatch(input,async()=>{if(!await authorized())throw Error('Store publication fence lost.');await port.upload(input,identity);});
 };
}
export const createPlayPublisher=(port:StorePublicationPort)=>publisher('android',port);
export const createAppStorePublisher=(port:StorePublicationPort)=>publisher('ios',port);
