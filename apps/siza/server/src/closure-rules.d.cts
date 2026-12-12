export function mergeGrants(direct:Record<string,string>,teams:Record<string,string>[]):Record<string,string>;
export function normalizeTags(tags:unknown):string[];
export function retryDelay(attempt:number):number;

export type BusinessCalendar={timezone:string;weekdays:number[];startHour:number;endHour:number;holidays?:string[]};
export function validateCalendar(calendar:BusinessCalendar):BusinessCalendar;
export function businessDeadline(start:number,hours:number,calendar:BusinessCalendar):number;

export function advanceWorkingTime(start:number,duration:number,calendar:BusinessCalendar|null):number;
export function remainingWorkingTime(start:number,end:number,calendar:BusinessCalendar|null):number;
export function pauseSla(now:number,ticket:{first_response_at?:Date|string|null;response_due_at?:Date|string|null;resolution_due_at?:Date|string|null;sla_calendar?:BusinessCalendar|null}):{at:number;response:number|null;resolution:number|null;calendar:BusinessCalendar|null};
export function resumeSla(now:number,pause:{at:number;response:number|null;resolution:number|null;calendar:BusinessCalendar|null}):{response:number|null;resolution:number|null};
