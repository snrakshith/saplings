/** Canonical delivery, notification governance and webhook APIs remain in their existing modules. */
export { NotificationService } from '../integrations/integrations.js';
export { NotificationGovernance } from '../domains/notification-governance.js';
export { sendInAppNotification } from '../domains/notifications.js';
export type Channel = 'email' | 'sms' | 'push' | 'in-app' | 'webhook';
export interface Template { id: string; version: number; locale: string; body: string }
/** Pure template renderer; host selects the approved tenant-scoped template before rendering. */
export function renderCommunicationTemplate(template: Template, variables: Readonly<Record<string, string>>) {
  return template.body.replace(/\{([\w-]+)\}/g, (_, key: string) => {
    if (!Object.hasOwn(variables, key) || typeof variables[key] !== 'string') throw new Error('Unbound template variable: ' + key);
    return variables[key];
  });
}

export { NotificationRetry, retryJobKey } from '../domains/notification-retry.js';
import type { ActorContext, Store } from '../types.js';
import { atomic, fail, hash, integer, scope, text } from '../runtime/primitives.js';
import type { Row } from '../runtime/primitives.js';
/** Resolve a published template and recipient preferences before handing off to an idempotent delivery worker. No direct provider effect. */
export async function prepareCommunication(store:Store,ctx:ActorContext,input:{templateId:string;revision:number;subjectId:string;channel:'email'|'sms'|'push'|'inapp';variables:Record<string,string>},authorize:(ctx:ActorContext,permission:string)=>Promise<void>){
  scope(ctx);await authorize(ctx,'notifications:send');text(input.templateId,'template',200);text(input.subjectId,'recipient',200);integer(input.revision,'revision');if(!['email','sms','push','inapp'].includes(input.channel))return fail('Invalid channel');
  return atomic(store,ctx.tenantId,async tx=>{const pref=await tx.get<Row>(ctx.tenantId,'notification-preferences',hash(input.subjectId+':'+input.channel));if(pref?.enabled===false)return {status:'suppressed' as const};const template=await tx.get<Row>(ctx.tenantId,'notification-template-versions',hash(JSON.stringify([input.templateId,input.revision])));if(!template)return fail('Published template not found','NOT_FOUND',404);const body=renderCommunicationTemplate({id:input.templateId,version:input.revision,locale:'',body:text(template.body,'body',4096)},input.variables);return {status:'ready' as const,body};});
}
