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
