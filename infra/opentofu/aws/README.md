# AWS OpenTofu starter deployment

This is a new, unvalidated infrastructure baseline, not a turnkey production deployment.
It creates a two-AZ VPC with public NAT subnets, private EKS worker subnets and isolated
data subnets, an EKS private API and managed workers, encrypted multi-AZ PostgreSQL
and encrypted multi-AZ Valkey. It creates chargeable AWS resources; do not apply
without cost, quota, IAM, region and security review.

## Provisioning workflow

Use an authorized AWS identity with scoped provisioning privileges. Configure an
encrypted, access-controlled remote state backend and locking before running init;
the supplied root has no backend configuration and defaults to local state.
The Valkey token is sensitive but will exist in state. Supply it from protected
automation, not a committed tfvars file. Do not commit state or plans.

Run `tofu fmt -check`, `tofu init`, `tofu validate` and `tofu plan` after supplying
the variables. Commit the provider lockfile after reviewing checksums and versions.
Choose currently supported EKS, PostgreSQL and Valkey versions in your region.
The EKS API is private: arrange a trusted VPC-connected administration runner.
The default node role includes CNI privileges; move these to a dedicated workload
identity as part of least-privilege review. Restrict database access further with
pod security groups or network policies. Configure ingress TLS, WAF, DNS,
S3, application IAM roles, external secrets, monitoring, backups/restore drills
and the application Helm deployment separately. Provision restricted application
database roles; never use the managed master credential in the application.

Database deletion protection is intentional. Final snapshot identifiers must be
reviewed before planned destruction. This module has not been initialized,
planned, applied or tested against AWS in this change.

## Optional shared ingress WAF

Provide project_alb_arn only after a reviewed regional Application Load Balancer exists.
The opt-in web ACL applies a source-IP rate limit and AWS IP reputation and known-bad-input
managed groups. It is chargeable and replaces any existing ALB web ACL association; coordinate
ownership before applying. It does not attach to an NLB. The default leaves WAF disabled.
Use an internet-facing ALB with HTTPS and a private edge target group; do not expose API pods.
Rate limits use the source IP observed by WAF, not an untrusted forwarded header.
Review NAT client behavior and false positives in staging, test signed webhook traffic,
and configure privacy-reviewed logging and alerts. Sampled requests are disabled.
No AWS resources have been provisioned by adding this reference.

## Network traffic visibility

VPC Flow Logs capture accepted and rejected network metadata in CloudWatch Logs by default.
The delivery role trusts only the account's regional VPC Flow Logs service and scopes write
access to the designated log group. Retention defaults to 30 days; set
`flow_log_retention_days` according to the data retention policy. CloudWatch encrypts logs
at rest by default; an optional existing KMS key can be supplied through
`flow_log_kms_key_arn` after reviewing its regional Logs service policy. Logs and ingestion
are chargeable. Review privacy, access, alerting and cost before deployment. To opt out,
explicitly set `enable_vpc_flow_logs = false`. Verify delivery and denied traffic in staging;
static validation is not evidence of successful AWS provisioning.

### EKS secret encryption

The EKS cluster explicitly uses a customer-managed KMS key for Kubernetes
secrets, with automatic key rotation and a 30-day deletion window. The
provisioning identity must be authorized to create the key and alias and grant
EKS access to the key. Review KMS charges and key lifecycle before applying or
destroying the stack. Never schedule key deletion while the cluster or retained
encrypted data still depends on it.
