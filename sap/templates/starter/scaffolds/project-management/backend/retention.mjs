// Bounded, restart-safe sweep; recheck candidates inside the same tenant transaction.
export async function cleanupBrowserState(store, tenantId, cursors = {}, now = Date.now()) {
  const next = {};
  for (const collection of ['project-browser-flows', 'project-browser-sessions']) {
    const page = await store.page(tenantId, collection, 100, cursors[collection]);
    await store.transaction(tenantId, async (tx) => {
      for (const candidate of page.items) {
        if (!Number.isFinite(candidate.expiresAt) || candidate.expiresAt > now) continue;
        const row = await tx.get(tenantId, collection, candidate.id);
        if (row && Number.isFinite(row.expiresAt) && row.expiresAt <= now)
          await tx.delete(tenantId, collection, row.id);
      }
    });
    next[collection] = page.next;
  }
  return next;
}
