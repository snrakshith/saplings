# Console database disaster recovery

## Preparation

Assign an incident commander and data owner. Identify the SQLite database, current release and schema, encrypted destination, backup key reference, session key reference, and external audit destination. Keep key material in separate access-controlled secret management; do not put keys in shell history, source control, or logs. Use a private encrypted filesystem for the temporary directory (TMPDIR) as snapshots are briefly plaintext there. Protect and replicate encrypted backup artifacts to a separate failure domain. Use one scheduled backup writer and a separate host-managed alert for failures.

## Snapshot and validation

From the Console package directory, inject SAPLINGS_CONSOLE_BACKUP_KEY as a 64-character hex secret through the approved runtime secret manager. Set SAPLINGS_CONSOLE_BACKUP_COUNT (default 14) and SAPLINGS_CONSOLE_BACKUP_DAYS (default 30). Commands:

```sh
pnpm backup:snapshot /data/console.sqlite /secure/console-backups
pnpm backup:validate /secure/console-backups/console-TIMESTAMP-ID.backup /data/console.sqlite
```

The snapshot uses SQLite's online backup API, AES-256-GCM, authenticated metadata, SHA-256 checksums and a private destination. Validation decrypts into an isolated temporary directory, checks SQLite integrity and foreign keys, and requires an exact schema fingerprint and user_version match with the trusted current-schema reference. A different schema requires an independently reviewed migration; never auto-migrate an unknown backup. Retention keeps the newest candidate and deletes only regular files with the owned naming convention. Schedule backups only after ensuring a valid recovery point exists; export ciphertext before local pruning.

## Incident response and recovery

1. Stop all Console writers, isolate the affected volume and preserve incident evidence; never overwrite the original database or copy a live WAL database with cp.
2. Identify the latest independently validated snapshot before corruption. Record its ciphertext checksum, key version, release and time. Retrieve the matching release and a trusted schema reference.
3. Validate the candidate on an isolated recovery host. If validation fails, use an earlier validated recovery point or escalate to the data owner; do not disable authentication or integrity checks.
4. Use `pnpm backup:recover SNAPSHOT CURRENT_SCHEMA_DB NEW_FILE` on the isolated recovery host. It performs the same checks and writes a new file in a private directory without overwriting an existing file. Restore to a new encrypted volume and verify before switching the deployment. Do not restart using an unverified database.
5. Before bringing the restored instance online, revoke restored browser sessions and pending login attempts, rotate affected local/operator credentials and session encryption key, and reconcile external audit delivery against the receiver; backup rollback may restore already revoked state or lose recent audit entries.
6. Run integrity and foreign-key checks; verify project, tenant, catalog, audit and authorization boundaries, login and logout, backup freshness and health probes. Confirm the expected release/schema and inspect audit delivery lag without leaking records.
7. Reopen private access only after incident commander and data owner approve. Keep public bind prohibited. Capture measured recovery point loss and recovery duration; compare with business-approved RPO/RTO. Do not claim targets until a timed recovery drill passes.

## Rollback

If the recovery candidate fails, stop the new instance, retain both volumes read-only, and return to the previous known-good isolated release/volume or repeat with a different validated snapshot. Do not merge divergent SQLite databases manually.
