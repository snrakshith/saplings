# Streaming, search and Vault

Pass a connected KafkaJS Producer to createKafkaPublisher(producer, topic) or a JetStream
client to createJetStreamPublisher(client, subject), from the corresponding queues subpath.
Kafka uses all-replica acknowledgements; JetStream checks the stream sequence and passes the
message ID for windowed deduplication. Configure producer deadlines, retries, broker ACLs,
TLS and consumer idempotency in the host. Consumer orchestration is not implemented here.

Search providers share SearchAdapter.search({ actor, query, limit }). Use a trusted actor and
authorization callback; configure fields to expose and an index prefix. A dedicated tenant index
is named prefix + '-' + SHA-256(tenantId). Do not use aliases that resolve multiple tenants.
OpenSearch/Elasticsearch use the multi_match query and reject results from an unexpected index;
Algolia uses a search-only key and fixed application endpoint. Index provisioning, updates and
per-record access enforcement are external. Test isolation, reindexing and deletion propagation.

Vault: import createVaultSecrets from @saplings/adapters/secrets/vault. Configure HTTPS origin,
KV v2 mount, short-lived token resolver and logical name mapping { path, field }. Call read(name).
Never expose this function as an arbitrary HTTP endpoint. Use least-privilege Vault policy,
workload authentication, credential renewal and rotation; no secret is cached or logged here.
