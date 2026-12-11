export type WorkspaceActor={sub:string;org:string;role:'admin'|'editor'|'viewer';grants:Record<string,string>;enabledDomains?:string[];planKey?:string};
export class WorkspaceIdentityError extends Error{status:number;}
export function mayAccess(actor:WorkspaceActor,domain:string,action:'read'|'write'):boolean;
export function resolveWorkspaceActor(token:string|undefined,domain:string,action:'read'|'write',request?:typeof fetch):Promise<WorkspaceActor>;
