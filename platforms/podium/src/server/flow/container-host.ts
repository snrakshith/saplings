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
