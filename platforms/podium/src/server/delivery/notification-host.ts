import type {Store,ActorContext} from '@saplings/sdk';
import type {RuntimeScope,RuntimeDomain,RuntimeOperation} from '../../shared/runtime-operations.js';
import type {RuntimeRepository} from './runtime-repository.js';
import type {WebsiteRepository} from './website-repository.js';
import type {DeliveryEvent,DeliveryOutbox} from './outbox.js';
import type {DeliveryWorkerConfiguration} from './worker-host.js';
import {InputError} from '../input.js';
import {createDeliveryNotificationRelay} from './notification-relay.js';
type Recipient={context:ActorContext;recipientId:string};
type Binding={scope:RuntimeScope;inboxTenantId:string};
type RuntimeSource=Pick<RuntimeRepository,'get'|'history'>;
type WebsiteSource=Pick<WebsiteRepository,'getRelease'|'history'>;
/** Verify the exact durable source revision before resolving the immutable requester. */
export async function notificationRequester(runtime:RuntimeSource,websites:WebsiteSource|undefined,scope:RuntimeScope,event:DeliveryEvent,signal:AbortSignal){
 if(signal.aborted)throw Error('Notification cancelled.');
 if(event.kind==='website'){
  if(!websites)throw Error('Website notification source unavailable.');
  const release=await websites.getRelease(scope,event.resourceId);
  const history=await websites.history(scope,event.resourceId);
  if(release.id!==event.resourceId||history.releaseId!==release.id||!history.events.some(row=>row.sequence===event.revision&&row.status===event.status&&row.at===event.at))throw Error('Notification source event unavailable.');
  return release.requestedBy;
 }
 const matches:{domain:RuntimeDomain;operation:RuntimeOperation}[]=[];
 for(const domain of ['flow','altair'] as const){
  try{matches.push({domain,operation:await runtime.get(scope,domain,event.resourceId)});}
  catch(e){if(!(e instanceof InputError&&e.status===404))throw e;}
 }
 const match=matches[0];
 if(matches.length!==1||!match||match.operation.id!==event.resourceId||match.operation.revision<event.revision||signal.aborted)throw Error('Notification source operation unavailable.');
 const history=await runtime.history(scope,match.domain,event.resourceId);
 if(!history.some(row=>row.revision===event.revision&&row.status===event.status&&row.at===event.at))throw Error('Notification source event unavailable.');
 return match.operation.requestedBy;
}
/** Compose the existing durable outbox with the existing transactional SDK inbox. Host
 * selects canonical stores, explicit scope-to-inbox bindings, identity mapping and current
 * membership authorization. Never infer recipient identity from an untrusted event body. */
export function createNotificationWorkerOutbox(config:{
 store:Store;outbox:DeliveryOutbox;runtime:RuntimeSource;websites?:WebsiteSource;bindings:readonly Binding[];
 resolve(scope:RuntimeScope,requestedBy:string,signal:AbortSignal):Promise<Recipient>;
 authorize(scope:RuntimeScope,event:DeliveryEvent,recipient:Recipient,signal:AbortSignal):Promise<boolean>;
}):NonNullable<DeliveryWorkerConfiguration['outbox']>{
 const relay=createDeliveryNotificationRelay({store:config.store,bindings:config.bindings,
  async resolve(scope,event,signal){
   const requester=await notificationRequester(config.runtime,config.websites,scope,event,signal);
   if(signal.aborted||!requester)throw Error('Notification requester unavailable.');
   return config.resolve(scope,requester,signal);
  },authorize:config.authorize});
 return {store:config.outbox,bindings:config.bindings.map(b=>({scope:{...b.scope},handler:relay}))};
}
