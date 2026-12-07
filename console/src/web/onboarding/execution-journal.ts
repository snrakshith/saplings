export type PendingExecution = {
  domain: 'flags' | 'workspace' | 'billing';
  revision: number;
  action: 'apply' | 'rollback' | 'provision';
  operationKey: string;
  expected?: string | null;
  prior?: string;
};

export function parsePending(raw: string | null): PendingExecution | undefined {
  if (!raw) return;
  try {
    const row = JSON.parse(raw) as PendingExecution;
    if (
      !row ||
      !['flags', 'workspace', 'billing'].includes(row.domain) ||
      !['apply', 'rollback', 'provision'].includes(row.action) ||
      (row.domain === 'flags' ? row.action === 'provision' : row.action !== 'provision') ||
      !Number.isSafeInteger(row.revision) ||
      row.revision < 1 ||
      !/^[a-f0-9-]{36}$/.test(row.operationKey) ||
      (row.domain === 'flags' &&
        row.expected !== null &&
        (typeof row.expected !== 'string' ||
          !/^[a-f0-9-]{36}$|^[a-f0-9]{64}$/.test(row.expected))) ||
      (row.action === 'rollback' &&
        (typeof row.prior !== 'string' || !/^[a-f0-9-]{36}$/.test(row.prior)))
    )
      return;
    return {
      domain: row.domain,
      revision: row.revision,
      action: row.action,
      operationKey: row.operationKey,
      expected: row.expected,
      prior: row.prior,
    };
  } catch {
    return;
  }
}
