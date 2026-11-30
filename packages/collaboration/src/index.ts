export interface DocumentScope {
  tenantId: string;
  documentId: string;
}

export interface Revision<T> {
  version: number;
  value: T;
}

export interface RevisionStore<T> {
  read(scope: DocumentScope): Promise<Revision<T> | undefined>;
  /** Atomically compare the stored version and replace it; missing documents have version zero. */
  compareAndSet(scope: DocumentScope, expected: number, next: Revision<T>): Promise<boolean>;
}

export function createMemoryRevisionStore<T>(): RevisionStore<T> {
  const documents = new Map<string, Revision<T>>();
  const key = (scope: DocumentScope) => JSON.stringify([scope.tenantId, scope.documentId]);
  return {
    async read(scope) {
      const current = documents.get(key(scope));
      return current && structuredClone(current);
    },
    async compareAndSet(scope, expected, next) {
      const id = key(scope);
      if ((documents.get(id)?.version ?? 0) !== expected) return false;
      documents.set(id, structuredClone(next));
      return true;
    },
  };
}

export class RevisionConflict extends Error {
  constructor() {
    super('Document revision conflict; reload before retrying');
    this.name = 'RevisionConflict';
  }
}

export function createCollaborationService<T, Actor>(options: {
  store: RevisionStore<T>;
  authorize(
    actor: Actor,
    scope: DocumentScope,
    action: 'read' | 'write',
  ): boolean | Promise<boolean>;
  parse(value: unknown): T;
}) {
  async function requireAccess(actor: Actor, scope: DocumentScope, action: 'read' | 'write') {
    if (
      !scope.tenantId ||
      !scope.documentId ||
      scope.tenantId.length > 256 ||
      scope.documentId.length > 256 ||
      !(await options.authorize(actor, scope, action))
    )
      throw new Error('Document access denied');
  }
  return {
    async read(actor: Actor, scope: DocumentScope) {
      const target = { ...scope };
      await requireAccess(actor, target, 'read');
      return options.store.read(target);
    },
    async save(actor: Actor, scope: DocumentScope, expected: number, value: unknown) {
      const target = { ...scope };
      await requireAccess(actor, target, 'write');
      if (!Number.isSafeInteger(expected) || expected < 0 || expected >= Number.MAX_SAFE_INTEGER)
        throw new Error('Invalid document revision');
      const next = { version: expected + 1, value: options.parse(value) };
      if (!(await options.store.compareAndSet(target, expected, next)))
        throw new RevisionConflict();
      return next;
    },
  };
}
