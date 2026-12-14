import {runtimeDriverRouter} from '../delivery/runtime-driver-router.js';
import {createEcsRuntimeDriver,type EcsContainerHost} from './ecs-container-driver.js';
import {createQualifiedEksRuntimeDriver} from './eks-container-profile.js';
import {withSignedContainerImages} from './container-image.js';
/** Single reviewed composition entry point. Both provider paths require signed images,
 * independent resource/network qualification and native service readiness. */
export function createContainerDeliveryDriver(config:{
 ecs?:EcsContainerHost;
 eks?:Parameters<typeof createQualifiedEksRuntimeDriver>[0];
 images:Parameters<typeof withSignedContainerImages>[1];
}){
 if(!config.ecs&&!config.eks)throw Error('No container delivery profiles configured.');
 return runtimeDriverRouter({
  ...(config.ecs?{'container:ecs':withSignedContainerImages(createEcsRuntimeDriver(config.ecs),config.images)}:{}),
  ...(config.eks?{'container:eks':withSignedContainerImages(createQualifiedEksRuntimeDriver(config.eks),config.images)}:{})
 });
}

/** Supply this reader to the existing Podium deliveryDiagnostics application option.
 * Provider bindings are trusted host configuration, never browser request data. */
export function createContainerDeliveryDiagnostics(config:{
 ecs?:EcsContainerHost;
 eks?:Parameters<typeof createQualifiedEksRuntimeDriver>[0];
}):import('../delivery/provider-diagnostics.js').DeliveryDiagnosticsReader{
 const ecs=config.ecs?createEcsRuntimeDriver(config.ecs):null;
 const eks=config.eks?createQualifiedEksRuntimeDriver(config.eks):null;
 return async(scope,operation,signal)=>{
  if(operation.plan.kind!=='container')throw Error('Container diagnostics unavailable.');
  const driver=operation.plan.spec.target==='ecs'?ecs:operation.plan.spec.target==='eks'?eks:null;
  if(!driver||signal.aborted)throw Error('Container diagnostics unavailable.');
  return driver.readDiagnostics(scope,operation,signal);
 };
}
