const transitions={open:['pending','resolved'],pending:['open','resolved'],resolved:['open','closed'],closed:['open']};
export function mayTransition(from,to){return Object.hasOwn(transitions,from)&&transitions[from].includes(to);}
export function validPriority(value){return ['low','normal','high','urgent'].includes(value);}
export function customerMessage(row){return {id:row.id,body:row.body,created_at:row.created_at};}
export function portalTicket(row){return {id:row.id,subject:row.subject,status:row.status,priority:row.priority,created_at:row.created_at,resolved_at:row.resolved_at};}
