import type {DeliveryDashboard,RuntimeStatus} from '@saplings/sdk/delivery';
const statuses:readonly RuntimeStatus[]=['proposed','approved','running','succeeded','failed','unknown','cancelled'];
/** Chart the authoritative journal, never estimate resource utilization. */
export function operationVolume(counts:DeliveryDashboard['counts']){
 return statuses.map(label=>({label,value:counts.filter(row=>row.status===label).reduce((sum,row)=>sum+row.count,0)}));
}
