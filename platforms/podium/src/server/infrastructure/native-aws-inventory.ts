import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import {
  createAwsInventoryReader,
  resourceDependencyGraph,
  type AwsScope,
  type AwsService,
  type Resource,
  type AwsReader,
} from './infrastructure-batch8.js';
import { collectAwsInventory } from './aws-inventory-graph.js';
type Run = (args: string[]) => Promise<unknown>;
const object = (v: unknown): Record<string, any> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Invalid AWS response');
  return v as Record<string, any>;
};
const array = (v: unknown): any[] => {
  if (!Array.isArray(v) || v.length > 2000) throw Error('Invalid AWS inventory page');
  return v;
};
const safe = (v: unknown) => {
  if (typeof v !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,255}$/.test(v))
    throw Error('Invalid AWS resource identity');
  return v;
};
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const operations = {
  vpc: ['ec2', 'describe-vpcs', 'Vpcs', '--max-results'],
  subnet: ['ec2', 'describe-subnets', 'Subnets', '--max-results'],
  ec2: ['ec2', 'describe-instances', 'Reservations', '--max-results'],
  eks: ['eks', 'list-clusters', 'clusters', '--max-results'],
  rds: ['rds', 'describe-db-instances', 'DBInstances', '--max-records'],
} as const;
export function nativeAwsInventory(input: unknown, runOverride?: Run) {
  const config = object(input);
  if (
    Object.keys(config).sort().join(',') !== 'binary,bindings' ||
    typeof config.binary !== 'string' ||
    !isAbsolute(config.binary) ||
    !Array.isArray(config.bindings) ||
    !config.bindings.length ||
    config.bindings.length > 20
  )
    throw Error('Invalid native AWS inventory config');
  const binary = config.binary as string,
    scopes: AwsScope[] = config.bindings.map((v: unknown) => {
      const b = object(v);
      if (
        Object.keys(b).sort().join(',') !== 'account,region' ||
        typeof b.account !== 'string' ||
        typeof b.region !== 'string' ||
        !/^\d{12}$/.test(b.account) ||
        !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(b.region)
      )
        throw Error('Invalid AWS inventory binding');
      return { account: b.account, region: b.region };
    });
  const run: Run =
    runOverride ??
    ((args) =>
      new Promise((resolve, reject) => {
        execFile(
          binary,
          [
            ...args,
            '--output',
            'json',
            '--no-cli-pager',
            '--no-cli-auto-prompt',
            '--cli-connect-timeout',
            '3',
            '--cli-read-timeout',
            '5',
          ],
          {
            timeout: 8000,
            maxBuffer: 2 * 1024 * 1024,
            env: { ...process.env, AWS_PAGER: '', AWS_MAX_ATTEMPTS: '1' },
          },
          (error, stdout) => {
            if (error) {
              reject(Error('AWS inventory command failed'));
              return;
            }
            try {
              resolve(JSON.parse(stdout));
            } catch {
              reject(Error('Invalid AWS inventory JSON'));
            }
          },
        );
      }));
  const readRaw: AwsReader = async (scope, service, limit, cursor) => {
    const caller = object(await run(['sts', 'get-caller-identity', '--region', scope.region]));
    if (caller.Account !== scope.account) throw Error('AWS credential account mismatch');
    let token: string | null = null,
      offset = 0,
      previous: string | undefined;
    if (cursor !== undefined) {
      const c = object(JSON.parse(cursor));
      if (
        Object.keys(c).sort().join(',') !== 'digest,offset,token' ||
        (c.token !== null && (typeof c.token !== 'string' || c.token.length > 1024)) ||
        !Number.isSafeInteger(c.offset) ||
        c.offset < 0 ||
        c.offset > 2000 ||
        (c.offset === 0
          ? c.digest !== null || c.token === null
          : typeof c.digest !== 'string' || !/^[a-f0-9]{64}$/.test(c.digest))
      )
        throw Error('Invalid native page cursor');
      token = c.token;
      offset = c.offset;
      previous = c.digest ?? undefined;
    }
    const [group, action, field, limitFlag] = operations[service],
      size = service === 'rds' ? Math.max(20, limit) : Math.max(5, limit);
    const result = object(
      await run([
        group,
        action,
        '--region',
        scope.region,
        '--no-paginate',
        limitFlag,
        String(size),
        ...(token === null ? [] : [service === 'rds' ? '--marker' : '--next-token', token]),
      ]),
    );
    const rows = array(result[field]),
      next =
        result[service === 'rds' ? 'Marker' : service === 'eks' ? 'nextToken' : 'NextToken'] ??
        null;
    if (
      next !== null &&
      (typeof next !== 'string' || !next || next.length > 1024 || next === token)
    )
      throw Error('Invalid AWS continuation');
    const row = (id: unknown, deps: unknown[]): Resource => ({
      ...scope,
      service,
      id: safe(id),
      dependencies: [
        ...new Set(deps.filter((v) => v !== undefined && v !== null).map(safe)),
      ].sort(),
    });
    let items: Resource[];
    if (service === 'vpc') items = rows.map((v) => row(v.VpcId, []));
    else if (service === 'subnet') items = rows.map((v) => row(v.SubnetId, [v.VpcId]));
    else if (service === 'ec2')
      items = rows.flatMap((v) =>
        array(v.Instances).map((i) => row(i.InstanceId, [i.VpcId, i.SubnetId])),
      );
    else if (service === 'eks')
      items = rows.map((v) => row('eks/' + safe(v), [])); // cluster names only; dependencies are unknown, never inferred
    else
      items = rows.map((v) =>
        row('rds/' + safe(v.DBInstanceIdentifier), [
          v.DBSubnetGroup?.VpcId,
          ...(v.DBSubnetGroup?.Subnets ?? []).map((s: any) => s.SubnetIdentifier),
        ]),
      );
    if (items.length > 2000 || new Set(items.map((v) => v.id)).size !== items.length)
      throw Error('AWS inventory page exceeds budget or duplicates');
    items.sort((a, b) => a.id.localeCompare(b.id));
    const mark = digest(items);
    if (previous !== undefined && (previous !== mark || offset >= items.length))
      throw Error('AWS inventory changed; restart discovery');
    const page = items.slice(offset, offset + limit);
    // Bound native page re-reads and bind offsets to the exact projected page digest.
    const continuation =
      offset + limit < items.length
        ? JSON.stringify({ token, offset: offset + limit, digest: mark })
        : next === null
          ? null
          : JSON.stringify({ token: next, offset: 0, digest: null });
    return { items: page, next: continuation };
  };
  const scoped = createAwsInventoryReader(scopes, readRaw);
  return {
    scopes: () => structuredClone(scopes),
    read: scoped,
    async graph(scope: AwsScope) {
      const { rows, truncatedServices } = await collectAwsInventory(scoped, scope);
      return {
        ...resourceDependencyGraph(
          rows.map((r) => ({ id: r.id, kind: r.service, dependencies: r.dependencies })),
        ),
        truncatedServices,
        complete: truncatedServices.length === 0,
      };
    },
  };
}
