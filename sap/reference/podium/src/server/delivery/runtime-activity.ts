import type {DeliveryDailyActivity} from '@saplings/types/delivery';
const dayMs=86400000;
export function activityWindow(now:number){
 if(!Number.isSafeInteger(now)||now<0||now>8640000000000000)throw Error('Invalid activity clock.');
 const day=Math.floor(now/dayMs);
 return {firstDay:Math.max(0,day-6),lastDay:day,start:Math.max(0,day-6)*dayMs,end:now};
}
const keys={proposed:'requested',succeeded:'succeeded',failed:'failed',unknown:'unknown',cancelled:'cancelled'} as const;
export function dailyActivity(window:ReturnType<typeof activityWindow>,rows:readonly Record<string,unknown>[]):DeliveryDailyActivity[]{
 const days=Array.from({length:window.lastDay-window.firstDay+1},(_,i)=>({date:new Date((window.firstDay+i)*dayMs).toISOString().slice(0,10),requested:0,succeeded:0,failed:0,unknown:0,cancelled:0}));
 const seen=new Set<string>();
 for(const row of rows){
  if(!['number','string','bigint'].includes(typeof row.day)||!['number','string','bigint'].includes(typeof row.count)||typeof row.status!=='string'||!Object.hasOwn(keys,row.status))throw Error('Invalid activity row.');
  const day=Number(row.day),count=Number(row.count),target=days[day-window.firstDay],key=keys[row.status as keyof typeof keys],identity=day+':'+key;
  if(!Number.isSafeInteger(day)||!target||!Number.isSafeInteger(count)||count<1||seen.has(identity))throw Error('Invalid activity aggregate.');
  seen.add(identity);target[key]=count;
 }
 return days;
}
