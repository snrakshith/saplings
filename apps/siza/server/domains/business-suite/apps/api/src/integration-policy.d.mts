export function integrationFingerprint(value:unknown):string;
export function sameSourceScope(value:unknown,org:string):boolean;
export function replayReceipt(receipt:{fingerprint:string;result:Record<string,unknown>}|undefined,digest:string):Record<string,unknown>|undefined;
