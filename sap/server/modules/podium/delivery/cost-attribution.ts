import type {RuntimeScope} from '../../../../shared/podium/delivery/index.ts';
export type UsageRecord={scope:RuntimeScope;operationId:string;meter:string;quantity:number;recordId:string;start:number;end:number};
export type Rate={meter:string;unitQuantity:number;microUnits:number;currency:string};
/** Aggregate exact integer micro-currency amounts from host-supplied metering.
 * Unknown prices remain unpriced, never silently treated as free. */
export function attributeDeliveryCost(scope:RuntimeScope,usage:readonly UsageRecord[],rates:readonly Rate[],currency:string){
 if(!/^[A-Z]{3}$/.test(currency)||usage.length>10000||rates.length>100)throw Error('Invalid attribution input.');
 const rateMap=new Map<string,Rate>(),seen=new Set<string>(),totals=new Map<string,bigint>(),unpriced=new Set<string>();
 for(const r of rates){
  if(r.currency!==currency||!r.meter||rateMap.has(r.meter)||!Number.isSafeInteger(r.unitQuantity)||r.unitQuantity<1||!Number.isSafeInteger(r.microUnits)||r.microUnits<0)throw Error('Invalid rate.');
  rateMap.set(r.meter,r);
 }
 for(const row of usage){
  const s=row.scope;
  if(s.projectId!==scope.projectId||s.tenantId!==scope.tenantId||s.environment!==scope.environment||!row.operationId||!row.recordId||!row.meter||seen.has(row.recordId)||![row.quantity,row.start,row.end].every(v=>Number.isSafeInteger(v)&&v>=0)||row.end<=row.start)throw Error('Invalid scoped usage.');
  seen.add(row.recordId);
  const rate=rateMap.get(row.meter);if(!rate){unpriced.add(row.meter);continue;}
  const numerator=BigInt(row.quantity)*BigInt(rate.microUnits),denominator=BigInt(rate.unitQuantity);
  const cost=(numerator+denominator/2n)/denominator;
  totals.set(row.operationId,(totals.get(row.operationId)??0n)+cost);
 }
 return {basis:'metered-estimate' as const,currency,complete:unpriced.size===0,unpricedMeters:[...unpriced].sort(),operations:[...totals].sort(([a],[b])=>a.localeCompare(b)).map(([operationId,amount])=>({operationId,microUnits:amount.toString()})),totalMicroUnits:[...totals.values()].reduce((a,b)=>a+b,0n).toString()};
}

export type ReviewedRateCard={id:string;source:string;currency:string;effectiveFrom:number;effectiveUntil:number;rates:readonly Rate[]};
/** Half-open reporting period, with explicit rate provenance. Cross-boundary usage must
 * be split by the trusted collector rather than prorated or silently omitted. */
export function attributeDeliveryPeriod(scope:RuntimeScope,usage:readonly UsageRecord[],card:ReviewedRateCard,period:{start:number;end:number}){
 const valid=(v:number)=>Number.isSafeInteger(v)&&v>=0;
 if(!/^[a-zA-Z0-9_.:-]{1,128}$/.test(card.id)||typeof card.source!=='string'||!card.source.trim()||card.source.length>256||/[\x00-\x1f\x7f]/.test(card.source)||
 ![card.effectiveFrom,card.effectiveUntil,period.start,period.end].every(valid)||period.start>=period.end||card.effectiveFrom>period.start||card.effectiveUntil<period.end)throw Error('Invalid reporting period or rate provenance.');
 if(usage.some(row=>row.start<period.start||row.end>period.end))throw Error('Usage outside reporting period; split at period boundary.');
 return {...attributeDeliveryCost(scope,usage,card.rates,card.currency),period:{...period},rateCard:{id:card.id,source:card.source,effectiveFrom:card.effectiveFrom,effectiveUntil:card.effectiveUntil},usageRecords:usage.length};
}
