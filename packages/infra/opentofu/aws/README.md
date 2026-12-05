# AWS OpenTofu composition

This greenfield infrastructure composition uses independently consumable modules for network, EKS, managed data, WAF and flow logs. It is not a turnkey production deployment.
It creates a two-AZ VPC with public NAT subnets, private EKS worker subnets and isolated
data subnets, an EKS private API and managed workers, encrypted multi-AZ PostgreSQL
and encrypted multi-AZ Valkey. It creates chargeable AWS resources; do not apply
without cost, quota, IAM, region and security review.

## Provisioning workflow

Use an authorized AWS identity with scoped provisioning privileges. Configure an
encrypted, access-controlled remote state backend and locking before running init;
the supplied root has no backend configuration and defaults to local state. Use the separate state-bootstrap root and configure the backend before provisioning.
The Valkey token is sensitive but will exist in state. Supply it from protected
automation, not a committed tfvars file. Do not commit state or plans.

Run `tofu fmt -check`, `tofu init`, `tofu validate` and `tofu plan` after supplying
the variables. Use `tofu init -lockfile=readonly` with the bundled provider lockfile. Review version and checksum changes for both executable roots during upgrades.
Choose currently supported EKS, PostgreSQL and Valkey versions in your region.
The EKS API is private: arrange a trusted VPC-connected administration runner.
The default node role includes CNI privileges; move these to a dedicated workload
identity as part of least-privilege review. Restrict database access further with
pod security groups or network policies. Configure ingress TLS, WAF, DNS,
S3, application IAM roles, external secrets, monitoring, backups/restore drills
and the application Helm deployment separately. Provision restricted application
database roles; never use the managed master credential in the application.

Database deletion protection is intentional. Final snapshot identifiers must be
reviewed before planned destruction. This rewritten module composition has not been planned or applied against AWS. Its resource addresses differ from the old flat root; do not point it at existing state.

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

## Independent module consumption

The root composes the five child modules under `modules/`. An application can instead
consume an individual module from a versioned copy of this package's asset bundle.

| Module | Inputs | Outputs |
| --- | --- | --- |
| network | Name, two AZs, VPC CIDR | VPC, public, app and data subnet IDs |
| eks | App subnets, cluster version, admin role, node types | Cluster and cluster security group |
| data | VPC, isolated subnets, client security group, database/cache versions and protected token | Database and cache endpoints, managed secret ARN |
| flow-logs | VPC, region, retention and optional KMS | CloudWatch log group |
| waf | Name, optional ALB ARN and rate limit | Web ACL ARN |

Pass a reviewed provider configuration in the consumer root. The composed default remains
two-AZ and greenfield. Apply only after inspecting a saved plan and estimated charges.

## Optional private compute and object storage

Set `private_vm` to use the private EC2 module with an approved AMI, instance profile, KMS key and restricted HTTPS egress. The module has no public IP or inbound SSH, requires IMDSv2 and encrypts its root disk. Supply VPC endpoints and DNS/SSM reachability; it is a single instance, not an HA service. The `object_storage` option provisions a private, versioned, KMS-encrypted S3 bucket with TLS enforcement and noncurrent version retention. Both are opt-in; no change to the default baseline. Validate IAM, KMS key policies, backups, budgets and live behavior before use. These modules can also be composed independently.

## Account-level budget

Optionally configure `account_budget` with `monthly_usd` and `notification_emails`. This creates an account-wide AWS Budgets cost budget; it is not a project-level cost cap. Compose it once per approved billing scope and verify notification delivery.
