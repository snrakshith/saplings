export type AwsService='vpc'|'subnet'|'ec2'|'eks'|'rds';
export type AwsScope={account:string;region:string};
export type Resource=AwsScope&{id:string;service:AwsService;dependencies:string[]};
export type AwsReader=(scope:AwsScope,service:AwsService,limit:number,cursor?:string)=>Promise<{items:Resource[];next:string|null}>;

const services: readonly AwsService[] = ['vpc', 'subnet', 'ec2', 'eks', 'rds'];
/** Admin-only read model. At most ten provider calls and 500 inventory rows.
 * A continuation means the graph is incomplete, not that unseen dependencies are absent.
 * Each service is traversed independently; no cross-account or region joins. */
export async function collectAwsInventory(read: AwsReader, scope: AwsScope) {
  const pages = await Promise.all(
    services.map(async (service) => {
      const rows: Resource[] = [],
        seen = new Set<string>();
      let cursor: string | undefined;
      let truncated = false;
      for (let index = 0; index < 2; index++) {
        const page = await read(scope, service, 50, cursor);
        if (!Array.isArray(page.items) || page.items.length > 50)
          throw Error('Inventory graph page exceeds budget');
        for (const row of page.items) {
          if (
            row.account !== scope.account ||
            row.region !== scope.region ||
            row.service !== service ||
            seen.has(row.id)
          )
            throw Error('Inventory graph scope or duplicate mismatch');
          seen.add(row.id);
          rows.push(row);
        }
        if (page.next === null) break;
        if (typeof page.next !== 'string' || !page.next || page.next === cursor)
          throw Error('Invalid inventory continuation');
        cursor = page.next;
        if (index === 1) truncated = true;
      }
      return { service, rows, truncated };
    }),
  );
  const rows = pages.flatMap((p) => p.rows);
  if (new Set(rows.map((row) => row.id)).size !== rows.length)
    throw Error('Ambiguous inventory resource identity');
  return { rows, truncatedServices: pages.filter((p) => p.truncated).map((p) => p.service) };
}
