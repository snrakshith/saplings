import { createHash } from 'node:crypto';
import type { Store, JsonRecord } from '@saplings/sdk';
import type { ProviderObservation } from '@saplings/sdk/workflows';
import type { TenantRuntimeTarget } from './runtime-tenant.js';
import { validatePair } from './tenants/platform-config.js';

const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const hex = /^[a-f0-9]{64}$/;
const operations = 'native-identity-operations',
  resources = 'native-identity-resources',
  cases = 'identity-provisioning-cases';
type Kind = 'identity-create' | 'configuration-create' | 'identity-undo' | 'configuration-undo';
type ResourceId = 'identity' | 'configuration';
type Case = {
  id: string;
  owner: string;
  bindingDigest: string;
  digest: string;
  revision: number;
  name: string;
  artifactSource?: string;
  approval?: { approvedBy?: string; expires: number };
};
type Resource = {
  id: ResourceId;
  owner: string;
  originalOperationId: string;
  digest: string;
  revision: number;
  content: string;
  contentDigest: string;
  dependency?: string;
  held: boolean;
};
type Receipt = {
  id: string;
  kind: Kind;
  owner: string;
  digest: string;
  revision: number;
  fingerprint: string;
  state: 'succeeded' | 'failed';
  effect: 'created' | 'removed' | 'none';
};
type Input = {
  kind: Kind;
  operationId: string;
  action: 'submit' | 'inspect';
  input?: JsonRecord;
  reference?: string;
};
const resourceId = (kind: Kind): ResourceId =>
  kind.startsWith('identity-') ? 'identity' : 'configuration';
const exact = (o: object, keys: string[]) =>
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const resourceValid = (r: Resource) => hash(JSON.parse(r.content)) === r.contentDigest;
const observation = (r: Receipt): ProviderObservation => ({ state: r.state, reference: r.id });
const fail = (msg: string): never => {
  throw Error(msg);
};

/** Native, exclusive, durable configuration-resource provider. Resource mutations and
 * receipts commit in the same tenant-scoped transaction. It manages validated Kingsman
 * realm and Harbor gateway documents, not external IdP accounts or running processes.
 * No other writer may use its collections. Activation consumers must pin the pair before
 * use; pinned resources cannot be compensated automatically. */
export function nativeIdentityProvider(
  store: Store,
  target: TenantRuntimeTarget,
  scope: string,
  bindingDigest: string,
  clock = Date.now,
) {
  if (!store.transaction) throw Error('Native identity provider requires transactions');
  const tx = <T>(work: (s: Store) => Promise<T>) => store.transaction!(scope, work);
  async function readCase(s: Store, actor: string) {
    const c = await s.get<Case>(scope, cases, 'current');
    if (!c || c.owner !== actor || c.bindingDigest !== bindingDigest || !c.artifactSource)
      throw Error('Native provider case unavailable');
    const a = JSON.parse(c.artifactSource);
    if (
      !a.draft ||
      a.draft.revision !== c.revision ||
      typeof a.requestedBy !== 'string' ||
      typeof a.approvedBy !== 'string' ||
      a.requestedBy === a.approvedBy ||
      hash([target.projectId, target.tenantId, target.environment, a.draft]) !== c.digest
    )
      throw Error('Native artifact integrity mismatch');
    return { c, pair: validatePair(a.draft.config) };
  }
  async function readResource(s: Store, id: ResourceId) {
    return s.get<Resource>(scope, resources, id);
  }
  function owned(r: Resource, c: Case, op: string) {
    return (
      r.owner === c.owner &&
      r.digest === c.digest &&
      r.revision === c.revision &&
      r.originalOperationId === op &&
      resourceValid(r)
    );
  }
  return {
    async dispatch(
      actor: string,
      request: Input,
      signal: AbortSignal,
    ): Promise<ProviderObservation> {
      if (
        !hex.test(request.operationId) ||
        ![
          'identity-create',
          'configuration-create',
          'identity-undo',
          'configuration-undo',
        ].includes(request.kind) ||
        !['submit', 'inspect'].includes(request.action) ||
        signal.aborted
      )
        throw Error('Invalid native operation');
      return tx(async (s) => {
        if (signal.aborted) throw Error('Native operation cancelled before dispatch');
        const { c, pair } = await readCase(s, actor),
          id = resourceId(request.kind),
          undo = request.kind.endsWith('-undo');
        const prior = await s.get<Receipt>(scope, operations, request.operationId);
        if (
          prior &&
          (prior.owner !== actor ||
            prior.kind !== request.kind ||
            prior.digest !== c.digest ||
            prior.revision !== c.revision)
        )
          throw Error('Native receipt binding mismatch');
        if (request.action === 'inspect') {
          if (request.reference !== undefined && request.reference !== request.operationId)
            throw Error('Native reference mismatch');
          return prior ? observation(prior) : { state: 'unknown', reference: request.operationId };
        }
        const input = request.input;
        if (
          !input ||
          !exact(
            input,
            undo
              ? ['configDigest', 'configRevision', 'originalOperationId']
              : ['configDigest', 'configRevision', 'name'],
          ) ||
          input.configDigest !== c.digest ||
          input.configRevision !== c.revision ||
          (undo
            ? typeof input.originalOperationId !== 'string' || !hex.test(input.originalOperationId)
            : input.name !== c.name)
        )
          throw Error('Native operation input mismatch');
        const fingerprint = hash([
          request.kind,
          c.digest,
          c.revision,
          undo ? input.originalOperationId : c.name,
        ]);
        if (prior) {
          if (prior.fingerprint !== fingerprint) throw Error('Native operation conflict');
          return observation(prior);
        }
        const receipt: Receipt = {
          id: request.operationId,
          kind: request.kind,
          owner: actor,
          digest: c.digest,
          revision: c.revision,
          fingerprint,
          state: 'succeeded',
          effect: 'none',
        };
        const existing = await readResource(s, id),
          identity = await readResource(s, 'identity'),
          configuration = await readResource(s, 'configuration');
        if (undo) {
          if (
            !c.approval?.approvedBy ||
            c.approval.approvedBy === actor ||
            c.approval.expires <= clock()
          )
            throw Error('Current independent compensation approval required');
          const originalId = String(input.originalOperationId),
            original = await s.get<Receipt>(scope, operations, originalId);
          if (
            !original ||
            original.kind !== id + '-create' ||
            original.owner !== actor ||
            original.digest !== c.digest ||
            original.revision !== c.revision
          )
            throw Error('Original operation ownership not established');
          if (original.effect === 'created') {
            if (
              !existing ||
              !owned(existing, c, originalId) ||
              existing.held ||
              (id === 'identity' && configuration)
            )
              receipt.state = 'failed';
            else {
              await s.delete(scope, resources, id);
              receipt.effect = 'removed';
            }
          } else if (original.state !== 'failed' || original.effect !== 'none')
            receipt.state = 'failed';
          // A terminal failed create with zero effects is a safe no-op; never delete a pre-existing resource.
        } else {
          const content = id === 'identity' ? pair.kingsman : pair.harbor;
          const dep = id === 'configuration' ? identity : undefined;
          const dependencyReceipt = dep
            ? await s.get<Receipt>(scope, operations, dep.originalOperationId)
            : undefined;
          if (
            existing ||
            content.metadata.environment !== target.environment ||
            (id === 'identity' && configuration) ||
            (id === 'configuration' &&
              (!dep ||
                dep.held ||
                !owned(dep, c, dep.originalOperationId) ||
                dependencyReceipt?.state !== 'succeeded' ||
                dependencyReceipt.effect !== 'created' ||
                dependencyReceipt.kind !== 'identity-create'))
          )
            receipt.state = 'failed';
          else {
            const r: Resource = {
              id,
              owner: actor,
              originalOperationId: receipt.id,
              digest: c.digest,
              revision: c.revision,
              content: JSON.stringify(content),
              contentDigest: hash(content),
              held: false,
              ...(dep && { dependency: dep.originalOperationId }),
            };
            await s.put(scope, resources, r);
            receipt.effect = 'created';
          }
        }
        await s.put(scope, operations, receipt);
        return observation(receipt);
      });
    },
    /** Host-only irreversible consumption fence. Export/activation is deliberately
     * separate from the Console HTTP API. Hold before returning material, never after. */
    async pinForRuntime(actor: string, expectedDigest: string, expectedRevision: number) {
      return tx(async (s) => {
        const { c, pair } = await readCase(s, actor),
          i = await readResource(s, 'identity'),
          g = await readResource(s, 'configuration');
        if (
          c.digest !== expectedDigest ||
          c.revision !== expectedRevision ||
          !i ||
          !g ||
          !owned(i, c, i.originalOperationId) ||
          !owned(g, c, g.originalOperationId) ||
          g.dependency !== i.originalOperationId ||
          i.contentDigest !== hash(pair.kingsman) ||
          g.contentDigest !== hash(pair.harbor)
        )
          return fail('Complete owned configuration pair required');
        for (const r of [i, g]) {
          const receipt = await s.get<Receipt>(scope, operations, r.originalOperationId);
          if (
            !receipt ||
            receipt.owner !== actor ||
            receipt.digest !== c.digest ||
            receipt.revision !== c.revision ||
            receipt.kind !== r.id + '-create' ||
            receipt.state !== 'succeeded' ||
            receipt.effect !== 'created'
          )
            return fail('Native receipt missing');
        }
        await s.put(scope, resources, { ...i, held: true });
        await s.put(scope, resources, { ...g, held: true });
        return pair;
      });
    },
  };
}
