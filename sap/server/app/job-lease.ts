/** Shared bounded claim attempt policy for durable local workers. */
export const MAX_JOB_ATTEMPTS=5;
export function leaseExhausted(attempts:number){return Number.isSafeInteger(attempts)&&attempts>=MAX_JOB_ATTEMPTS;}

export function notificationEligibility(now:number){return {$or:[{status:'pending' as const,nextAt:{$lte:now}},{status:'running' as const,leaseUntil:{$lte:now}}]};}
export function deliveryEligibility(now:number){return {$or:[{state:'queued' as const,availableAt:{$lte:now}},{state:'running' as const,leaseUntil:{$lte:now}}]};}
export function provisioningEligibility(now:Date){return {$or:[{state:'queued' as const},{state:'running' as const,leaseUntil:{$lte:now}}]};}
export function claimExpiry(now:number,duration:number){if(!Number.isSafeInteger(now)||!Number.isSafeInteger(duration)||duration<1000||duration>300000)throw Error('invalid_claim_lease');return now+duration;}
