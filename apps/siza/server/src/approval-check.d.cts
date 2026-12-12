export type ApprovalCheck={organizationId:string;actorId:string;timestamp:number};
export function signature(key:string,body:ApprovalCheck):string;
export function verifyApprovalCheck(key:string|undefined,body:ApprovalCheck,sig:string|undefined,now?:number):boolean;
export function checkLocalApproval(organizationId:string,actorId:string,key:string|undefined,request?:typeof fetch):Promise<boolean>;
