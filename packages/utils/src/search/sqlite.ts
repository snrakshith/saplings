import { initializeIndex } from './sqlite-schema.js';
import type { SearchDatabase, SearchScope, IndexedDocument } from './sqlite-types.js';
import type { SearchProvider } from './provider-types.js';

/** Server-side SQLite FTS5 adapter. Resolve the tenant and reader from a verified principal. */
export function createSqliteSearch<T, C>(
  db: SearchDatabase,
  scopeOf: (context: C) => SearchScope,
  parse: (raw: unknown) => T,
) {
  initializeIndex(db);
  const write = db.prepare(
    `INSERT INTO saplings_documents(tenant,id,text,item,readers,facets) VALUES(?,?,?,?,?,?) ON CONFLICT(tenant,id) DO UPDATE SET text=excluded.text,item=excluded.item,readers=excluded.readers,facets=excluded.facets`,
  );
  const remove = db.prepare('DELETE FROM saplings_documents WHERE tenant=? AND id=?');
  const provider: SearchProvider<T, C> = {
    async search(context, query, signal) {
      signal?.throwIfAborted();
      const { tenantId, reader } = scopeOf(context);
      if (!tenantId || !reader) throw new Error('Verified tenant and reader required');
      const limit = query.limit ?? 20;
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500 || query.text.length > 500)
        throw new Error('Invalid search query');
      const filters = Object.entries(query.filters ?? {}).filter(([, values]) => values.length);
      if (filters.length > 32 || filters.some(([, values]) => values.length > 100))
        throw new Error('Too many filters');
      const conditions = ['tenant=?', 'EXISTS (SELECT 1 FROM json_each(d.readers) WHERE value=?)'];
      const args = [tenantId, reader];
      const terms = query.text.match(/[\p{L}\p{N}]+/gu) ?? [];
      if (query.text.trim() && !terms.length) return { items: [], facets: {} };
      if (terms.length) {
        conditions.push(
          'd.rowid IN (SELECT rowid FROM saplings_terms WHERE saplings_terms MATCH ?)',
        );
        args.push(terms.map((t) => '"' + t + '"*').join(' AND '));
      }
      for (const [field, values] of filters) {
        conditions.push(
          'EXISTS (SELECT 1 FROM json_each(d.facets) f,json_each(f.value) v WHERE f.key=? AND v.value IN (SELECT value FROM json_each(?)))',
        );
        args.push(field, JSON.stringify(values));
      }
      const from = ' FROM saplings_documents d WHERE ' + conditions.join(' AND ');
      db.exec('SAVEPOINT saplings_search');
      try {
        const page = db
          .prepare('SELECT id,item' + from + ' AND id>? ORDER BY id LIMIT CAST(? AS INTEGER)')
          .all(...args, query.cursor ?? '', String(limit + 1));
        const counts = db
          .prepare(
            'SELECT f.key field,v.value value,count(DISTINCT d.id) n FROM (SELECT id,facets' +
              from +
              ') d,json_each(d.facets) f,json_each(f.value) v GROUP BY f.key,v.value',
          )
          .all(...args);
        const facets: Record<string, Record<string, number>> = Object.create(null);
        for (const row of counts)
          (facets[String(row.field)] ??= Object.create(null))[String(row.value)] = Number(row.n);
        return {
          items: page.slice(0, limit).map((row) => parse(JSON.parse(String(row.item)))),
          facets,
          ...(page.length > limit ? { nextCursor: String(page[limit - 1].id) } : {}),
        };
      } finally {
        db.exec('RELEASE saplings_search');
      }
    },
  };
  return {
    provider,
    upsert(doc: IndexedDocument<T>) {
      if (
        !doc.tenantId ||
        !doc.id ||
        !Array.isArray(doc.readers) ||
        doc.readers.some((r) => typeof r !== 'string' || !r)
      )
        throw new Error('Invalid search document');
      write.run(
        doc.tenantId,
        doc.id,
        doc.text,
        JSON.stringify(doc.item),
        JSON.stringify(doc.readers),
        JSON.stringify(doc.facets ?? {}),
      );
    },
    remove: (tenantId: string, id: string) => {
      remove.run(tenantId, id);
    },
  };
}
