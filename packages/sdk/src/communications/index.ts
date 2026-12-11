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
