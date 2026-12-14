import type { RuntimeScope,RuntimeOperation } from '../../shared/runtime-operations.js';
import type { RuntimeDriver } from '../delivery/runtime-worker.js';
import type { MobileArtifact } from './mobile-artifacts.js';
import { selectStoreArtifact } from './mobile-artifacts.js';

type Input={scope:RuntimeScope;operation:RuntimeOperation;signal:AbortSignal};
type BuildReceipt={commit:string;runner:'linux'|'macos';artifacts:MobileArtifact[];receiptId:string};
/** Host owns isolation, immutable checkout, signing verification and publication credentials.
 * The publisher must journal an at-most-once dispatch bound to the current fence. */
export interface NativeMobileHost {
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 build(input:Input & {fence:string}):Promise<BuildReceipt>;
 verifySigning(input:Input & {build:BuildReceipt;artifact:MobileArtifact}):Promise<boolean>;
 publish(input:Input & {build:BuildReceipt;artifact:MobileArtifact;fence:string}):Promise<'submitted'|'rejected-before-write'|'unknown'>;
 observe(input:Input):Promise<'verified'|'unknown'>;
}
const supported=(op:RuntimeOperation)=>op.plan.kind==='mobile'&&op.plan.spec.releaseKind==='native'&&['android','ios'].includes(String(op.plan.spec.platform));
/** Native mobile pipeline composition, not a concrete Fastlane/store client. OTA is deliberately denied. */
export function createNativeMobileDriver(host:NativeMobileHost):RuntimeDriver{
 return {
  async authorize(scope,operation){return supported(operation)&&await host.authorize(scope,operation);},
  async execute(input){
   const {scope,operation,signal}=input;
   if(!supported(operation)||signal.aborted||!await host.authorize(scope,operation))return 'rejected-before-write';
   const spec=operation.plan.spec,platform=spec.platform==='ios'?'ios':'android';
   const build=await host.build(input);
   if(signal.aborted||build.commit!==spec.commit||build.runner!==(platform==='ios'?'macos':'linux')||!/^[a-zA-Z0-9_-]{16,128}$/.test(build.receiptId)||!Array.isArray(build.artifacts)||build.artifacts.length>32)return 'rejected-before-write';
   const artifact=selectStoreArtifact(build.artifacts,platform);
   if(!/^[a-f0-9]{64}$/.test(artifact.sha256)||!Number.isSafeInteger(artifact.bytes)||artifact.bytes<1||!await host.verifySigning({...input,build,artifact}))return 'rejected-before-write';
   if(signal.aborted||!await host.authorize(scope,operation))return 'rejected-before-write';
   return host.publish({...input,build,artifact});
  },
  async observe(input){return !input.signal.aborted&&supported(input.operation)&&await host.authorize(input.scope,input.operation)?host.observe(input):'unknown';}
 };
}
