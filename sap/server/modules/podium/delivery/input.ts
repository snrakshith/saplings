export class InputError extends Error {constructor(message:string,readonly status=400){super(message);}}
export function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new InputError('Expected a JSON object.');return value as Record<string,unknown>;}
