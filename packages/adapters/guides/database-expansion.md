# MySQL, MongoDB and SQLite

These Store implementations preserve the SDK callback contract: every operation is scoped to a
trusted tenant, mutations commit or roll back together, and audit writes are insert-only. Do not
perform external calls inside a transaction callback. Neither MySQL nor MongoDB adds PostgreSQL's
forced RLS. Give access only to the trusted application, use independent migration credentials,
and verify workload authorization and backups before production.

- MySQL: apply the migration as the owner, including audit triggers. Inject a mysql2/promise pool
  (or a typed transport wrapper). Configure TLS, pool size, InnoDB lock wait and statement deadlines.
  All transactions obtain a per-tenant lock row. Never delete lock rows while workloads are active.
- MongoDB: configure a replica set or sharded deployment with transactions; use two dedicated
  collections, records and locks. Create a unique compound index on { tenant: 1, collection: 1,
  id: 1 } with simple collation. The default _id index protects inserts. Inject a MongoClient,
  records/locks collection transports, and ping callback. A tenant lock update makes conflicts fail
  closed; no automatic callback retry is performed. Reconcile ambiguous commit outcomes.
- SQLite: use a local persistent filesystem with restrictive ownership, WAL-aware backup and one
  store instance per process. It is not a high-availability store.

Required acceptance: real driver compatibility, cross-tenant rejection, concurrent atomic counter,
rollback and audit immutability, pagination, restart persistence, connection interruption,
ambiguous commit reconciliation, least privilege and backup restoration. No real MySQL or MongoDB
instance was deployed as part of this change.
