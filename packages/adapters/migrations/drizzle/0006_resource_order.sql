-- Supports tenant-scoped chronological keyset pages without reading whole collections.
-- Apply during a migration window: ordinary CREATE INDEX can block writes.
CREATE INDEX IF NOT EXISTS sapling_records_resource_order_idx
  ON sapling_records (
    tenant_id, collection, (coalesce(body->>'createdAt', '') COLLATE "C"), (id COLLATE "C")
  );
