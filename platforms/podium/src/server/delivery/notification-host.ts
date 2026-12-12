import type {Store,ActorContext} from '@saplings/sdk';
import type {RuntimeScope,RuntimeDomain,RuntimeOperation} from '../../shared/runtime-operations.js';
import type {RuntimeRepository} from './runtime-repository.js';
import type {WebsiteRepository} from './website-repository.js';
import type {DeliveryEvent,DeliveryOutbox} from './outbox.js';
import type {DeliveryWorkerConfiguration} from './worker-host.js';
import {InputError} from '../input.js';
import {createDeliveryNotificationRelay} from './notification-relay.js';
import {hostJson} from '../host-json.js';
import {createHash} from 'node:crypto';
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

/** Opt-in concrete host configuration. No inference of inbox tenants or recipients.
 * Membership authority is queried again after resolution; it must be independent
 * of the outbox and verify current membership for the exact scope and recipient. */
export function createHostedNotificationOutbox(config:{
 store:Store;outbox:DeliveryOutbox;runtime:RuntimeSource;websites?:WebsiteSource;
 bindings:readonly (Binding & {actorId:string;recipients:Readonly<Record<string,string>>})[];
 membershipEndpoint:string;membershipToken:string;
 alertEndpoint?:string;alertToken?:string;
},send=fetch):NonNullable<DeliveryWorkerConfiguration['outbox']>{
 const safe=/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,199}$/;
 const key=(scope:RuntimeScope)=>JSON.stringify([scope.projectId,scope.tenantId,scope.environment]);
 const configured=new Map<string,{inboxTenantId:string;actorId:string;recipients:Map<string,string>}>();
 if(!Array.isArray(config.bindings)||!config.bindings.length||config.bindings.length>100||Boolean(config.alertEndpoint)!==Boolean(config.alertToken))throw Error('Invalid hosted notification configuration.');
 for(const b of config.bindings){
  if(!safe.test(b.actorId)||!b.recipients||typeof b.recipients!=='object'||Array.isArray(b.recipients)||configured.has(key(b.scope)))throw Error('Invalid hosted recipient binding.');
  const entries: [string, unknown][] = Object.entries(b.recipients);
  if(!entries.length||entries.length>1000||entries.some(([actor,recipient])=>!safe.test(actor)||typeof recipient!=='string'||!safe.test(recipient)))throw Error('Invalid hosted recipient map.');
  configured.set(key(b.scope),{inboxTenantId:b.inboxTenantId,actorId:b.actorId,recipients:new Map(entries.map(([actor, recipient]) => {
    if (typeof recipient !== 'string') throw Error('Invalid hosted recipient map.');
    return [actor, recipient];
  }))});
 }
 const membership=hostJson(config.membershipEndpoint,config.membershipToken,send);
 const alerts=config.alertEndpoint&&config.alertToken?hostJson(config.alertEndpoint,config.alertToken,send):undefined;
 const worker=createNotificationWorkerOutbox({...config,async resolve(scope,requester,signal){
  const bound=configured.get(key(scope)),recipientId=bound?.recipients.get(requester);
  if(!bound||!recipientId||signal.aborted)throw Error('Notification recipient unavailable.');
  return {context:{tenantId:bound.inboxTenantId,actorId:bound.actorId},recipientId};
 },async authorize(scope,event,recipient,signal){
  const bound=configured.get(key(scope));
  if(!bound||signal.aborted)return false;
  const requester=await notificationRequester(config.runtime,config.websites,scope,event,signal);
  if(bound.recipients.get(requester)!==recipient.recipientId)return false;
  const request={scope,inboxTenantId:bound.inboxTenantId,requester,recipientId:recipient.recipientId,actorId:bound.actorId};
  const value=await membership(request,signal) as Record<string,unknown>|null;
  return !signal.aborted&&value?.allowed===true&&value.inboxTenantId===request.inboxTenantId&&value.requester===request.requester&&value.recipientId===request.recipientId&&value.actorId===request.actorId&&!!value.scope&&typeof value.scope==='object'&&['projectId','tenantId','environment'].every(k=>(value.scope as Record<string,unknown>)[k]===scope[k as keyof RuntimeScope]);
 }});
 if(!alerts)return worker;
 // Existing transactional inbox is replay-safe. Alert sink must deduplicate the stable
 // event identity and echo the receipt; no blind retry with a new id or raw provider logs.
 return {...worker,bindings:worker.bindings.map(b=>({...b,async handler(scope:RuntimeScope,event:DeliveryEvent,signal:AbortSignal){
  await b.handler(scope,event,signal);
  if(!((event.kind==='runtime'&&['failed','unknown'].includes(event.status))||(event.kind==='website'&&event.status==='dead')))return;
  if(signal.aborted)throw Error('Alert cancelled.');
  const eventId='podium-alert:'+createHash('sha256').update(JSON.stringify([key(scope),event.key])).digest('hex');
  const receipt=await alerts({scope,eventId,kind:event.kind,status:event.status,operationId:event.resourceId,revision:event.revision,at:event.at},signal) as Record<string,unknown>|null;
  if(signal.aborted||receipt?.accepted!==true||receipt.eventId!==eventId)throw Error('Alert receipt unavailable.');
 }}))};
}
