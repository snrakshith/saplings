const transitions={open:['pending','resolved'],pending:['open','resolved'],resolved:['open','closed'],closed:['open']};
export function mayTransition(from,to){return Object.hasOwn(transitions,from)&&transitions[from].includes(to);}
export function validPriority(value){return ['low','normal','high','urgent'].includes(value);}
export function customerMessage(row){return {id:row.id,body:row.body,created_at:row.created_at};}
export function portalTicket(row){return {id:row.id,subject:row.subject,status:row.status,priority:row.priority,created_at:row.created_at,resolved_at:row.resolved_at};}

export function mergeEligible(source,target){
 return !!source&&!!target&&source.id!==target.id&&source.organization_id===target.organization_id&&!!source.customer_id&&source.customer_id===target.customer_id&&source.record_owner_id===target.record_owner_id&&source.queue_id===target.queue_id&&!source.merged_into&&!target.merged_into&&['open','pending','resolved'].includes(source.status)&&['open','pending'].includes(target.status);
}
