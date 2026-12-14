import { createHash, randomUUID } from 'node:crypto';
import {
  ProviderOperations,
  ProviderWorkflow,
  type OperationDriver,
  type ProviderObservation,
} from '@saplings/sdk/workflows';
import type { ActorContext, JsonRecord, Store } from '@saplings/sdk';
import { checkedTarget } from './runtime-tenant-bound.js';
import type { TenantRuntimeTarget } from './runtime-tenant.js';
import { hostJson } from './host-json.js';
import { InputError } from './input.js';
import { nativeIdentityProvider } from './native-identity-provider.js';

const workflowName = 'managed-identity-config';
const revision = 'identity-config-v1';
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const hex = /^[a-f0-9]{64}$/;
const identifier = /^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,199}$/;
const kinds = [
  'identity-create',
  'configuration-create',
  'configuration-undo',
  'identity-undo',
] as const;
type Kind = (typeof kinds)[number];
type Target = TenantRuntimeTarget;
type Binding = { target: Target; endpoint: string; credentialEnv: string };
type Artifact = { draft: unknown; requestedBy: string; approvedBy: string };
type Case = {
  id: 'current';
  owner: string;
  bindingDigest: string;
  digest: string;
  revision: number;
  name: string;
  workflowId?: string;
  artifactSource?: string;
  approval?: {
    id: string;
    requestedBy: string;
    reason: string;
    expires: number;
    approvedBy?: string;
  };
};
const collection = 'identity-provisioning-cases';
const targetKey = (t: Target) => JSON.stringify([t.projectId, t.tenantId, t.environment]);
const tenantKey = (t: Target) => 'identity-provisioning-' + digest(targetKey(t));
const record = (v: unknown) => {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw new InputError('Invalid provisioning response.', 502);
  return v as Record<string, unknown>;
};
const fields = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));

/** Host-controlled exact target broker. The remote implementation MUST durably bind
 * create and inverse operations to original resource ownership and never undo pre-existing resources. */
export function identityProvisioning(
  store: Store,
  config: unknown,
  secret: (name: string) => string | undefined,
  send = fetch,
  clock = Date.now,
) {
  if (!store.transaction) throw Error('Identity provisioning requires transactional storage.');
  if (!Array.isArray(config) || !config.length || config.length > 100)
    throw Error('Invalid identity provisioning bindings.');
  const registry = new Map<
    string,
    {
      target: Target;
      bindingDigest: string;
      call?: ReturnType<typeof hostJson>;
      native?: ReturnType<typeof nativeIdentityProvider>;
    }
  >();
  for (const value of config) {
    const item = record(value);
    if (item.provider === 'native' && fields(item, ['target', 'provider'])) {
      const t = checkedTarget(item.target as Target),
        scope = tenantKey(t);
      if (registry.has(scope)) throw Error('Duplicate native identity binding.');
      const bindingDigest = digest([targetKey(t), 'native-config-provider-v1']);
      registry.set(scope, {
        target: t,
        bindingDigest,
        native: nativeIdentityProvider(store, t, scope, bindingDigest, clock),
      });
      continue;
    }
    if (!fields(item, ['target', 'endpoint', 'credentialEnv']))
      throw Error('Invalid identity provisioning binding.');
    const b = item as unknown as Binding,
      t = checkedTarget(b.target);
    if (
      typeof b.endpoint !== 'string' ||
      typeof b.credentialEnv !== 'string' ||
      !/^SAPLINGS_IDENTITY_[A-Z0-9_]{1,80}$/.test(b.credentialEnv)
    )
      throw Error('Invalid identity provisioning binding.');
    const token = secret(b.credentialEnv);
    if (!token || registry.has(tenantKey(t)))
      throw Error('Invalid or duplicate identity provisioning binding.');
    registry.set(tenantKey(t), {
      target: t,
      bindingDigest: digest([targetKey(t), new URL(b.endpoint).href, b.credentialEnv]),
      call: hostJson(b.endpoint, token, send),
    });
  }
  const binding = (ctx: ActorContext) => {
    const b = registry.get(ctx.tenantId);
    if (!b) throw new InputError('Identity provisioning not configured.', 503);
    return b;
  };
  const context = (t: Target, actor: string): ActorContext => {
    if (!identifier.test(actor)) throw new InputError('Invalid actor.', 403);
    const tenantId = tenantKey(checkedTarget(t));
    if (!registry.has(tenantId)) throw new InputError('Identity provisioning not configured.', 503);
    return { tenantId, actorId: actor };
  };
  const authorize = async (ctx: ActorContext, name: string) => {
    binding(ctx);
    if (name !== workflowName || ctx.impersonatorId)
      throw new InputError('Provisioning denied.', 403);
  };
  const observe = async (
    ctx: ActorContext,
    kind: Kind,
    operationId: string,
    action: 'submit' | 'inspect',
    input: JsonRecord | undefined,
    reference: string | undefined,
    signal: AbortSignal,
  ): Promise<ProviderObservation> => {
    const b = binding(ctx),
      requestId = randomUUID();
    if (!hex.test(operationId)) throw Error('Invalid provider operation.');
    const payload = {
      schema: 'saplings-identity-provisioning-v1',
      requestId,
      target: b.target,
      actor: ctx.actorId,
      kind,
      operationId,
      action,
      ...(input && { input }),
      ...(reference && { reference }),
    };
    if (b.native)
      return b.native.dispatch(
        ctx.actorId,
        { kind, operationId, action, input, reference },
        signal,
      );
    if (!b.call) throw Error('Provider unavailable');
    const value = record(await b.call(payload, signal));
    if (
      !fields(value, [
        'schema',
        'requestId',
        'target',
        'kind',
        'operationId',
        'action',
        'result',
      ]) ||
      value.schema !== payload.schema ||
      value.requestId !== requestId ||
      targetKey(checkedTarget(value.target as Target)) !== targetKey(b.target) ||
      value.kind !== kind ||
      value.operationId !== operationId ||
      value.action !== action
    )
      throw Error('Provider observation binding mismatch.');
    const result = record(value.result);
    if (
      !fields(result, ['state', 'reference']) ||
      !['accepted', 'running', 'succeeded', 'failed', 'unknown'].includes(String(result.state)) ||
      typeof result.reference !== 'string' ||
      !identifier.test(result.reference)
    )
      throw Error('Invalid provider observation.');
    // Remote terminal state means authoritative completion or terminal failure, not merely timeout.
    return { state: result.state as ProviderObservation['state'], reference: result.reference };
  };
  const drivers: Record<string, OperationDriver> = Object.fromEntries(
    kinds.map((kind) => [
      kind,
      {
        submit: (ctx: ActorContext, id: string, input: JsonRecord, signal: AbortSignal) =>
          observe(ctx, kind, id, 'submit', input, undefined, signal),
        inspect: (
          ctx: ActorContext,
          id: string,
          reference: string | undefined,
          signal: AbortSignal,
        ) => observe(ctx, kind, id, 'inspect', undefined, reference, signal),
      },
    ]),
  );
  const tx = <T>(ctx: ActorContext, work: (s: Store) => Promise<T>) =>
    store.transaction!(ctx.tenantId, work);
  const read = async (ctx: ActorContext, s: Store = store) => {
    const row = await s.get<Case>(ctx.tenantId, collection, 'current');
    if (row && row.bindingDigest !== binding(ctx).bindingDigest)
      throw new InputError(
        'Provisioning broker binding changed; manual reconciliation required.',
        409,
      );
    return row;
  };
  const owned = async (ctx: ActorContext) => {
    const row = await read(ctx);
    if (!row || row.owner !== ctx.actorId)
      throw new InputError('Provisioning case not found.', 404);
    return row;
  };
  const permitUndo = async (ctx: ActorContext) => {
    const row = await owned(ctx);
    if (
      !row.approval?.approvedBy ||
      row.approval.approvedBy === ctx.actorId ||
      row.approval.expires <= clock()
    )
      throw new InputError('Independent current compensation approval required.', 403);
  };
  const ops = new ProviderOperations(store, drivers, 5000, async (ctx, kind, action) => {
    binding(ctx);
    if (!kinds.includes(kind as Kind)) throw new InputError('Unsupported operation.', 403);
    if (kind.endsWith('-undo') && action === 'submit') await permitUndo(ctx);
  });
  const definition = {
    revision,
    steps: [
      {
        kind: 'identity-create',
        input: (_ctx: ActorContext, p: Readonly<JsonRecord>) => ({
          name: p.name,
          configDigest: p.digest,
          configRevision: p.revision,
        }),
        compensation: {
          kind: 'identity-undo',
          input: (_ctx: ActorContext, p: Readonly<JsonRecord>, originalOperationId: string) => ({
            configDigest: p.digest,
            configRevision: p.revision,
            originalOperationId,
          }),
        },
      },
      {
        kind: 'configuration-create',
        input: (_ctx: ActorContext, p: Readonly<JsonRecord>) => ({
          name: p.name,
          configDigest: p.digest,
          configRevision: p.revision,
        }),
        compensation: {
          kind: 'configuration-undo',
          input: (_ctx: ActorContext, p: Readonly<JsonRecord>, originalOperationId: string) => ({
            configDigest: p.digest,
            configRevision: p.revision,
            originalOperationId,
          }),
        },
      },
    ],
  };
  const workflow = new ProviderWorkflow(
    store,
    ops,
    { [workflowName]: definition },
    authorize,
    permitUndo,
  );
  const publicCase = (r: Case) => ({
    owner: r.owner,
    digest: r.digest,
    revision: r.revision,
    workflowId: r.workflowId,
    approval: r.approval,
  });
  const audit = async (s: Store, ctx: ActorContext, event: string, caseId: string) =>
    s.put(ctx.tenantId, 'audit', {
      id: randomUUID(),
      actorId: ctx.actorId,
      event,
      caseId,
      at: clock(),
    });
  return {
    configured: (t: Target) => registry.has(tenantKey(checkedTarget(t))),
    async status(t: Target, actor: string) {
      const ctx = context(t, actor),
        row = await read(ctx);
      if (!row) return null;
      // Reviewers can see state but cannot execute on behalf of the owner. Internal read uses persisted owner only.
      const state = row.workflowId
        ? await workflow.get({ ...ctx, actorId: row.owner }, row.workflowId)
        : null;
      return { ...publicCase(row), state };
    },
    async pinNativeRuntime(
      t: Target,
      actor: string,
      expectedDigest: string,
      expectedRevision: number,
    ) {
      const ctx = context(t, actor),
        row = await owned(ctx),
        native = binding(ctx).native;
      if (!native || !row.workflowId) throw new InputError('Native workflow unavailable.', 409);
      const state = await workflow.get(ctx, row.workflowId);
      if (state.state !== 'succeeded')
        throw new InputError('Successful native workflow required.', 409);
      return native.pinForRuntime(actor, expectedDigest, expectedRevision);
    },
    /** Host-only resolver. Never expose the snapshot via status or an unauthenticated API. */
    async resolveArtifact(
      t: Target,
      actor: string,
      expectedDigest: string,
      expectedRevision: number,
    ) {
      const ctx = context(t, actor),
        row = await owned(ctx);
      if (row.digest !== expectedDigest || row.revision !== expectedRevision || !row.artifactSource)
        throw new InputError('Immutable provisioning artifact unavailable.', 409);
      const artifact = JSON.parse(row.artifactSource) as Artifact;
      if (
        digest([t.projectId, t.tenantId, t.environment, artifact.draft]) !== row.digest ||
        record(artifact.draft).revision !== row.revision ||
        !identifier.test(artifact.requestedBy) ||
        !identifier.test(artifact.approvedBy) ||
        artifact.requestedBy === artifact.approvedBy
      )
        throw new InputError('Provisioning artifact integrity mismatch.', 409);
      return artifact;
    },
    async start(
      t: Target,
      actor: string,
      input: { name: string; digest: string; revision: number; artifact?: Artifact },
    ) {
      const ctx = context(t, actor);
      if (
        !hex.test(input.digest) ||
        !Number.isSafeInteger(input.revision) ||
        input.revision < 1 ||
        typeof input.name !== 'string' ||
        !input.name.trim() ||
        input.name.length > 100
      )
        throw new InputError('Invalid approved configuration.');
      let artifactSource: string | undefined;
      if (input.artifact !== undefined) {
        const artifact = input.artifact;
        if (
          !identifier.test(artifact.requestedBy) ||
          !identifier.test(artifact.approvedBy) ||
          artifact.requestedBy === artifact.approvedBy ||
          record(artifact.draft).revision !== input.revision ||
          digest([t.projectId, t.tenantId, t.environment, artifact.draft]) !== input.digest
        )
          throw new InputError('Approved artifact binding mismatch.', 409);
        artifactSource = JSON.stringify(artifact);
        if (Buffer.byteLength(artifactSource) > 8 * 1024 * 1024)
          throw new InputError('Approved artifact exceeds bound.', 413);
      }
      const row = await tx(ctx, async (s) => {
        const old = await read(ctx, s);
        if (old) {
          if (
            old.owner !== actor ||
            old.digest !== input.digest ||
            old.revision !== input.revision ||
            old.name !== input.name ||
            (artifactSource !== undefined && old.artifactSource !== artifactSource)
          )
            throw new InputError('Existing provisioning case must be reconciled.', 409);
          return old;
        }
        const next: Case = {
          id: 'current',
          owner: actor,
          bindingDigest: binding(ctx).bindingDigest,
          name: input.name,
          digest: input.digest,
          revision: input.revision,
          ...(artifactSource !== undefined && { artifactSource }),
        };
        await s.put(ctx.tenantId, collection, next);
        await audit(s, ctx, 'identity.provisioning.claimed', input.digest);
        return next;
      });
      // Stable key permits recovery if process exits between claim and workflow attachment.
      const result = await workflow.start(ctx, workflowName, 'current', {
        name: row.name,
        digest: row.digest,
        revision: row.revision,
      });
      await tx(ctx, async (s) => {
        const current = await read(ctx, s);
        if (
          !current ||
          current.owner !== actor ||
          (current.workflowId && current.workflowId !== result.id)
        )
          throw new InputError('Provisioning case changed.', 409);
        if (!current.workflowId)
          await s.put(ctx.tenantId, collection, { ...current, workflowId: result.id });
      });
      return result;
    },
    async advance(t: Target, actor: string) {
      const ctx = context(t, actor),
        row = await owned(ctx);
      if (!row.workflowId) throw new InputError('Resume the same start request first.', 409);
      return workflow.advance(ctx, row.workflowId);
    },
    async reconcile(t: Target, actor: string) {
      const ctx = context(t, actor),
        row = await owned(ctx);
      if (!row.workflowId) throw new InputError('Resume the same start request first.', 409);
      return workflow.advance(ctx, row.workflowId, true);
    },
    async requestCompensation(t: Target, actor: string, reason: string) {
      const ctx = context(t, actor),
        row = await owned(ctx);
      if (typeof reason !== 'string' || !reason.trim() || reason.length > 500 || !row.workflowId)
        throw new InputError('Invalid compensation request.');
      const state = await workflow.get(ctx, row.workflowId);
      if (
        state.state !== 'failed' ||
        state.compensation?.state === 'succeeded' ||
        state.compensation?.state === 'failed'
      )
        throw new InputError('Only a recoverable failed workflow can be compensated.', 409);
      return tx(ctx, async (s) => {
        const current = await read(ctx, s);
        if (!current || current.owner !== actor || current.workflowId !== row.workflowId)
          throw new InputError('Provisioning case changed.', 409);
        if (current.approval && current.approval.expires > clock())
          throw new InputError('Current compensation request already exists.', 409);
        const approval = {
          id: randomUUID(),
          requestedBy: actor,
          reason: reason.trim(),
          expires: clock() + 900000,
        };
        await s.put(ctx.tenantId, collection, { ...current, approval });
        await audit(s, ctx, 'identity.compensation.requested', approval.id);
        return approval;
      });
    },
    async approveCompensation(t: Target, actor: string, id: string) {
      const ctx = context(t, actor);
      return tx(ctx, async (s) => {
        const row = await read(ctx, s),
          approval = row?.approval;
        if (
          !row ||
          !approval ||
          approval.id !== id ||
          approval.expires <= clock() ||
          approval.approvedBy
        )
          throw new InputError('Compensation request unavailable.', 409);
        if (row.owner === actor || approval.requestedBy === actor)
          throw new InputError('Independent reviewer required.', 403);
        const next = { ...approval, approvedBy: actor };
        await s.put(ctx.tenantId, collection, { ...row, approval: next });
        await audit(s, ctx, 'identity.compensation.approved', id);
        return next;
      });
    },
    async compensate(t: Target, actor: string) {
      const ctx = context(t, actor),
        row = await owned(ctx);
      await permitUndo(ctx);
      if (!row.workflowId) throw new InputError('Provisioning workflow missing.', 409);
      return workflow.compensate(ctx, row.workflowId);
    },
  };
}
export type IdentityProvisioning = ReturnType<typeof identityProvisioning>;
