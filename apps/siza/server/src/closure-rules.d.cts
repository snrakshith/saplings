export function mergeGrants(direct:Record<string,string>,teams:Record<string,string>[]):Record<string,string>;
export function normalizeTags(tags:unknown):string[];
export function retryDelay(attempt:number):number;
