export class InputError extends Error {readonly status:number;constructor(message:string,status=400){super(message);this.status=status;}}
export function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new InputError('Expected a JSON object.');return value as Record<string,unknown>;}
