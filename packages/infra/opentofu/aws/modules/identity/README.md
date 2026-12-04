# EKS workload secret identity

Compose this module for an existing EKS cluster with the Pod Identity Agent installed and an existing namespace/service account. It grants read access only to explicitly named Secrets Manager secrets and optional KMS keys. Use the service account with a namespace-scoped External Secrets Operator store or approved workload. Configure the KMS key policy and private endpoints separately. It does not create secret values, rotation schedules or Kubernetes credentials. Verify trust tags, agent availability, cross-namespace denial and rotation in staging.
