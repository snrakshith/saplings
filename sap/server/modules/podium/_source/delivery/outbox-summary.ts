import type {DeliveryOutboxSummary} from '@saplings/types/delivery';
export function outboxSummary(rows:readonly Record<string,unknown>[]):DeliveryOutboxSummary{
 const counts:DeliveryOutboxSummary={pending:0,running:0,delivered:0,dead:0},seen=new Set<string>();
 for(const row of rows){
  const state=row.state;
  if(typeof state!=='string'||!Object.hasOwn(counts,state)||seen.has(state)||!['number','string','bigint'].includes(typeof row.count))throw Error('Invalid outbox summary.');
  const count=Number(row.count);
  if(!Number.isSafeInteger(count)||count<1)throw Error('Invalid outbox count.');
  seen.add(state);counts[state as keyof DeliveryOutboxSummary]=count;
 }
 return counts;
}
