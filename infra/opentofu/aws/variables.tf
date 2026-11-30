variable "region" {
  type = string
}

variable "name" {
  type = string
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,23}$", var.name)) && !endswith(var.name, "-")
    error_message = "Use a 3–24 character lowercase resource prefix, without a trailing hyphen."
  }
}

variable "availability_zones" {
  type = list(string)
  validation {
    condition     = length(var.availability_zones) == 2 && length(distinct(var.availability_zones)) == 2
    error_message = "Provide exactly two different availability zones in the selected region."
  }
}

variable "vpc_cidr" {
  type    = string
  default = "10.40.0.0/16"
  validation {
    condition     = can(cidrnetmask(var.vpc_cidr)) && can(cidrsubnet(var.vpc_cidr, 4, 7))
    error_message = "Provide a valid IPv4 CIDR with room for eight subnets."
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

variable "postgres_engine_version" {
  type        = string
  description = "Select an available RDS PostgreSQL version in the chosen region."
}

variable "postgres_instance_class" {
  type    = string
  default = "db.t4g.medium"
}

variable "valkey_engine_version" {
  type        = string
  description = "Select an available ElastiCache Valkey version in the chosen region."
}

variable "valkey_node_type" {
  type    = string
  default = "cache.t4g.small"
}

variable "valkey_auth_token" {
  type        = string
  sensitive   = true
  description = "Supply a randomly generated token via a protected secret input; it is stored in state."
  validation {
    condition     = can(regex("^[A-Za-z0-9]{32,128}$", var.valkey_auth_token))
    error_message = "Use 32–128 random alphanumeric characters."
  }
}
