export function mergeGrants(direct:Record<string,string>,teams:Record<string,string>[]):Record<string,string>;
export function normalizeTags(tags:unknown):string[];
export function retryDelay(attempt:number):number;

export type BusinessCalendar={timezone:string;weekdays:number[];startHour:number;endHour:number};
export function validateCalendar(calendar:BusinessCalendar):BusinessCalendar;
export function businessDeadline(start:number,hours:number,calendar:BusinessCalendar):number;
