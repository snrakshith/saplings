export type DomainEvent={id:string;source:'lms'|'cms'|'forms';organizationId:string;actorId:string;resourceId:string;type:string;version:1};
export function event(source:DomainEvent['source'],org:string,actor:string,id:unknown,type:string):DomainEvent;
export function pending(e:DomainEvent):DomainEvent&{attempts:number;availableAt:Date};
export function deliver(e:DomainEvent,request?:typeof fetch):Promise<void>;
export function startDrain<T extends DomainEvent>(read:()=>Promise<T[]>,ack:(e:T)=>Promise<unknown>,failed:(e:T)=>Promise<unknown>):()=>void;
export function startMongoDrain(model:any):()=>void;
export function listDeadMongo(model:any,org:string):Promise<{id:string;source:string;type:string;resourceId:string;attempts:number}[]>;
export function replayDeadMongo(model:any,org:string,id:string):Promise<boolean>;
