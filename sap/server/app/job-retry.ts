/** Shared bounded exponential backoff for claimed local jobs. */
export function retryDelay(attempts:number):number{
 if(!Number.isSafeInteger(attempts)||attempts<0)throw new RangeError('invalid retry attempt');
 return Math.min(60000,1000*2**Math.min(attempts,6));
}
