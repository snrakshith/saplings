import type {ContainerTarget} from './container-target.js';

/** The image remains the executable contract; never rewrite its entrypoint or inject user secrets.
 * Node and SSR images must honor PORT and bind on all workload interfaces. */
export function containerRuntimeProfile(t:Pick<ContainerTarget,'runtime'|'port'|'healthPath'>){
 if(t.runtime==='container')return null;
 if(t.runtime!=='node'&&t.runtime!=='ssr')throw Error('Unknown container runtime.');
 const environment=[
  {name:'NODE_ENV',value:'production'},
  {name:'PORT',value:String(t.port)},
  {name:'HOST',value:'0.0.0.0'},
  ...(t.runtime==='ssr'?[{name:'HOSTNAME',value:'0.0.0.0'}]:[])
 ];
 const startPeriod=t.runtime==='ssr'?60:30;
 return {environment,startPeriod,startupProbe:{httpGet:{path:t.healthPath,port:t.port},periodSeconds:5,timeoutSeconds:3,failureThreshold:startPeriod/5}};
}
export function eksAutoscalingPolicy(t:ContainerTarget,cpuTargetPercent:number){
 if(t.maxReplicas<=t.replicas||!Number.isSafeInteger(cpuTargetPercent)||cpuTargetPercent<30||cpuTargetPercent>90)throw Error('Invalid EKS scaling policy.');
 return {apiVersion:'autoscaling/v2',kind:'HorizontalPodAutoscaler',metadata:{name:t.name,namespace:t.namespace,labels:{
 'app.kubernetes.io/managed-by':'podium','saplings.io/flow-resource':t.resourceIdentity,'saplings.io/flow-operation':t.operationIdentity}},
 spec:{scaleTargetRef:{apiVersion:'apps/v1',kind:'Deployment',name:t.name},minReplicas:t.replicas,maxReplicas:t.maxReplicas,
 metrics:[{type:'Resource',resource:{name:'cpu',target:{type:'Utilization',averageUtilization:cpuTargetPercent}}}],
 behavior:{scaleDown:{stabilizationWindowSeconds:300}}}};
}
