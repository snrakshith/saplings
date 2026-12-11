import type { ActorContext, Store } from '../types.js';
import { atomic, scope, text } from '../runtime/primitives.js';
export interface CostRecord { id: string; tenantId: string; projectId: string; service: string; environment: string; currency: string; amountMinor: number; start: string; end: string; source: string }
export interface Budget { tenantId: string; currency: string; limitMinor: number }
function currencyCode(value: string) { if (!/^[A-Z]{3}$/.test(value)) throw new Error('Invalid currency'); }
function amount(value: number) { if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid amount'); }
/** Provisional cost accounting, not invoicing. Trusted server host must authorize operations. */
export class CostLedger {
  constructor(private readonly store: Store) {}
  async record(ctx: ActorContext, input: Omit<CostRecord, 'tenantId'>) {
    scope(ctx); amount(input.amountMinor); currencyCode(input.currency);
    for (const v of [input.id, input.projectId, input.service, input.environment, input.source]) text(v, 'cost metadata', 200);
    const start = Date.parse(input.start), end = Date.parse(input.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw new Error('Invalid cost interval');
    const row = { ...input, tenantId: ctx.tenantId };
    return atomic(this.store, ctx.tenantId, async tx => {
      const previous = await tx.get<CostRecord>(ctx.tenantId, 'finops-costs', row.id);
      if (previous) {
        const fields: (keyof CostRecord)[] = ['id','tenantId','projectId','service','environment','currency','amountMinor','start','end','source'];
        if (fields.some(k => previous[k] !== row[k])) throw new Error('Conflicting cost event');
        return false;
      }
      await tx.put(ctx.tenantId, 'finops-costs', row);
      return true;
    });
  }
  async setBudget(ctx: ActorContext, input: Omit<Budget, 'tenantId'>) {
    scope(ctx); amount(input.limitMinor); currencyCode(input.currency);
    await this.store.put(ctx.tenantId, 'finops-budgets', { ...input, tenantId: ctx.tenantId, id: input.currency });
  }
  async summary(ctx: ActorContext, currency: string) {
    scope(ctx); currencyCode(currency);
    return atomic(this.store, ctx.tenantId, async tx => {
      const rows = (await tx.list<CostRecord>(ctx.tenantId, 'finops-costs')).filter(r => r.currency === currency);
      const actualMinor = rows.reduce((total, row) => total + row.amountMinor, 0); amount(actualMinor);
      const limitMinor = (await tx.get<Budget>(ctx.tenantId, 'finops-budgets', currency))?.limitMinor;
      return { tenantId: ctx.tenantId, currency, actualMinor, limitMinor, exceeded: limitMinor !== undefined && actualMinor > limitMinor, provisional: true as const };
    });
  }
}

export interface CostProvider {id:string;read(ctx:ActorContext,cursor?:string,signal?:AbortSignal):Promise<{items:readonly Omit<CostRecord,'tenantId'|'source'>[];next?:string}>}
/** Replay-safe provider page ingestion. Provider must return stable source IDs and authorized tenant costs. */
export async function ingestCostPage(store:Store,ctx:ActorContext,provider:CostProvider,authorize:(ctx:ActorContext,permission:string)=>Promise<void>,cursor?:string,signal?:AbortSignal){
  scope(ctx);await authorize(ctx,'finops:write');text(provider.id,'provider',100);
  const page=await provider.read(ctx,cursor,signal);signal?.throwIfAborted();
  if(!Array.isArray(page.items)||page.items.length>500)throw Error('Invalid cost page');
  return atomic(store,ctx.tenantId,async tx=>{
    const ledger=new CostLedger(tx);let recorded=0;
    for(const item of page.items){if(await ledger.record(ctx,{...item,id:JSON.stringify([provider.id,item.id]),source:provider.id}))recorded++;}
    return {recorded,next:page.next};
  });
}
