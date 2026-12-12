import {createHash} from 'node:crypto';
import {sendInAppNotification} from '@saplings/sdk/notifications';
import type {ActorContext,Store} from '@saplings/sdk';
import type {RuntimeScope} from '../../shared/runtime-operations.js';
import type {DeliveryEvent} from './outbox.js';
type Recipient={context:ActorContext;recipientId:string};
type Binding={scope:RuntimeScope;inboxTenantId:string};
const key=(scope:RuntimeScope)=>JSON.stringify([scope.projectId,scope.tenantId,scope.environment]);
const safe=/^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,199}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const messages:Readonly<Record<string,string>>=Object.freeze({
 'website:ready':'Website build is ready for release selection.',
 'website:dead':'Website build exhausted its attempts.',
 'runtime:succeeded':'Runtime operation succeeded.',
 'runtime:failed':'Runtime operation failed.',
 'runtime:unknown':'Runtime operation requires independent reconciliation.',
 'runtime:cancelled':'Runtime operation was cancelled.',
});
/** Opt-in handler for the durable delivery outbox, using the canonical SDK inbox.
 * Host resolves one stable recipient per event and independently verifies membership.
 * Bindings map a full Podium scope to an exclusive SDK inbox tenant; no tenant-ID guessing. */
export function createDeliveryNotificationRelay(config:{
 store:Store;bindings:readonly Binding[];
 resolve(scope:RuntimeScope,event:DeliveryEvent,signal:AbortSignal):Promise<Recipient>;
 authorize(scope:RuntimeScope,event:DeliveryEvent,recipient:Recipient,signal:AbortSignal):Promise<boolean>;
}){
 if(!config.store.transaction||!config.bindings.length||config.bindings.length>100)throw Error('Transactional notification store and scoped bindings required.');
 const mapped=new Map<string,string>(),tenants=new Set<string>();
 for(const b of config.bindings){
  const k=key(b.scope);
  if(!safe.test(b.scope.projectId)||!safe.test(b.scope.tenantId)||!['development','staging','production','test'].includes(b.scope.environment)||
   !safe.test(b.inboxTenantId)||mapped.has(k)||tenants.has(b.inboxTenantId))throw Error('Invalid notification scope binding.');
  mapped.set(k,b.inboxTenantId);tenants.add(b.inboxTenantId);
 }
 return async function notify(scope:RuntimeScope,event:DeliveryEvent,signal:AbortSignal){
  const tenant=mapped.get(key(scope));
  if(!tenant||signal.aborted)throw Error('Notification scope unavailable.');
  if(!uuid.test(event.resourceId)||!Number.isSafeInteger(event.revision)||event.revision<1||!Number.isSafeInteger(event.at)||event.at<0||
    (event.kind==='runtime'?event.key!=='runtime:'+event.resourceId+':'+event.revision:event.kind==='website'?event.key!=='website:'+event.revision:true))throw Error('Invalid delivery notification event.');
  const messageKey=event.kind+':'+event.status;
  if(!Object.hasOwn(messages,messageKey))return; // Explicitly ignore non-terminal events.
  const recipient=await config.resolve(scope,event,signal);
  if(!recipient||recipient.context.tenantId!==tenant||!safe.test(recipient.context.actorId)||!safe.test(recipient.recipientId)||signal.aborted||
    !await config.authorize(scope,event,recipient,signal)||signal.aborted)throw Error('Notification recipient denied.');
  // One event identity even if a host mapping changes during replay: SDK rejects conflicting recipients.
  const eventKey='podium-delivery:'+createHash('sha256').update(JSON.stringify([key(scope),event.key])).digest('hex');
  await sendInAppNotification(config.store,recipient.context,{to:recipient.recipientId,body:messages[messageKey]!,eventKey});
 };
}
