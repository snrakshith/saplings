export type ReportScope = { projectId: string; tenantId: string; environment: string };

/** Verify the exact v1 server projection before creating a browser download. */
export async function verifyReportSnapshot(value: unknown, scope: ReportScope) {
  const invalid = () => new Error('Report snapshot integrity or scope check failed.');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const row = value as Record<string, unknown>;
  const { schema, projectId, tenantId, environment, capturedAt, count, items, sha256 } = row;
  if (
    Object.keys(row).length !== 8 ||
    schema !== 'saplings-starter-report-export-v1' ||
    !scope.projectId ||
    !scope.tenantId ||
    !scope.environment ||
    projectId !== scope.projectId ||
    tenantId !== scope.tenantId ||
    environment !== scope.environment ||
    typeof capturedAt !== 'string' ||
    !Number.isFinite(Date.parse(capturedAt)) ||
    !Array.isArray(items) ||
    items.length > 1000 ||
    count !== items.length ||
    typeof sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(sha256)
  )
    throw invalid();
  for (const item of items) {
    if (
      !item ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      Object.keys(item).length !== 4 ||
      typeof item.id !== 'string' ||
      !item.id ||
      item.id.length > 512 ||
      !['createdAt', 'completedAt'].every(
        (key) =>
          item[key] === null ||
          (typeof item[key] === 'string' && Number.isFinite(Date.parse(item[key]))),
      ) ||
      !(item.visits === null || (Number.isSafeInteger(item.visits) && item.visits >= 0))
    )
      throw invalid();
  }
  const canonical = {
    schema,
    projectId,
    tenantId,
    environment,
    capturedAt,
    count,
    items: items.map(({ id, createdAt, completedAt, visits }) => ({
      id,
      createdAt,
      completedAt,
      visits,
    })),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(canonical));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actual = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  if (actual !== sha256) throw invalid();
  return { ...canonical, sha256 };
}
