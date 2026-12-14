import type {Principal} from './identity.ts';
import {permits,roles} from './identity.ts';
import {jsonObject} from './validation.ts';
export const workspaceCapabilities=['CMS','Forma','LMS','WebBuilder'] as const;
export type WorkspaceCapability=(typeof workspaceCapabilities)[number];
export function workspaceCapability(feature:unknown):WorkspaceCapability|null{
 switch(feature){case 'cms':case 'content-studio':return 'CMS';case 'forma':return 'Forma';case 'lms':return 'LMS';case 'web-builder':return 'WebBuilder';default:return null;}
}
export function canWorkspace(actor:Principal,capability:WorkspaceCapability,action:'read'|'write'){
 if(!workspaceCapabilities.includes(capability)||!roles.includes(actor.role)||!['read','write'].includes(action)||!permits(actor.role,action)||actor.businessGrants!==undefined&&(!jsonObject(actor.businessGrants)||Object.values(actor.businessGrants).some(v=>v!=='read'&&v!=='write')))return false;
 if(actor.role==='admin'||actor.role==='owner')return true;
 const grant=actor.businessGrants?.[capability];return grant==='write'||action==='read'&&grant==='read';
}
