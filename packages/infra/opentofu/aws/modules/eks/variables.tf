variable "name" {
  type = string
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,23}$", var.name)) && !endswith(var.name, "-")
    error_message = "Use a 3–24 character lowercase resource prefix, without a trailing hyphen."
  }
}

variable "cluster_version" {
  type        = string
  description = "An EKS Kubernetes version supported in the chosen region."
}

variable "cluster_admin_principal_arn" {
  type        = string
  description = "An existing IAM role ARN for cluster administration, not a session ARN."
  validation {
    condition     = can(regex("^arn:[^:]+:iam::[0-9]{12}:role/.+$", var.cluster_admin_principal_arn))
    error_message = "Use an IAM role ARN."
  }
}

variable "node_instance_types" {
  type    = list(string)
  default = ["m6i.large"]
}

variable "app_subnet_ids" {
  type = list(string)
}
