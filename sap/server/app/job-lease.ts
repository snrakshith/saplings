/** Shared bounded claim attempt policy for durable local workers. */
export const MAX_JOB_ATTEMPTS=5;
export function leaseExhausted(attempts:number){return Number.isSafeInteger(attempts)&&attempts>=MAX_JOB_ATTEMPTS;}
