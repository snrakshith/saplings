# Remote state bootstrap

This separate greenfield OpenTofu root provisions a private versioned S3 bucket,
rotating customer-managed KMS key and encrypted DynamoDB lock table with PITR.
Use an authorized bootstrap identity, review costs, and protect bootstrap state
in a separate approved backend. Never commit state, saved plans or credentials.
Use distinct buckets or IAM prefixes and roles for each trust boundary.

Render and validate with `tofu init -backend=false -lockfile=readonly` and `tofu validate`.
Plan with reviewed inputs and provision only after independent approval.
The output values feed `createAwsStatePlan` from @saplings/infra. Configure
the main root's S3 backend separately; the bootstrap root must not use its own
not-yet-created backend. Review key policy and workload role permissions,
bucket version restore, locking behavior and backup retention in staging.
No live provisioning is implied.
