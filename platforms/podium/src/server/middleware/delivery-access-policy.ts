import type {ConsoleGrant} from './operator-policy.js';
const delivery=/^\/projects\/[^/]+\/tenants\/[^/]+\/environments\/[^/]+\/delivery-platform(?:\/|$)/i;
/** Express routers match static path segments case-insensitively by default.
 * Recognize aliases before the admin shortcut and reject noncanonical delivery paths. */
export function isDeliveryPath(path:string){return delivery.test(path);}
export function canonicalDeliveryPath(path:string){return isDeliveryPath(path)&&path===path.toLowerCase()&&!path.includes('%');}
/** New delivery mutation routes inherit step-up rather than maintaining a fragile endpoint list. */
export function deliveryMutationRequiresMfa(method:string,path:string){
 return ['POST','PUT','PATCH','DELETE'].includes(method)&&delivery.test(path);
}
/** Only an already authenticated SSO principal can present its verified bearer to native
 * project membership checks for read-only delivery. No mutation or machine grant bypass. */
export function deliveryReadAuthorization(grant:ConsoleGrant,method:string,path:string,header:string|undefined,browserAuthorization:string|undefined){
 if(browserAuthorization)return browserAuthorization;
 return ['GET','HEAD'].includes(method)&&delivery.test(path)&&grant.id.startsWith('sso:')&&!grant.machinePrincipal?header:undefined;
}
