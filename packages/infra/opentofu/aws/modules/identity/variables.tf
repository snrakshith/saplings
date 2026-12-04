variable "name" {
  type = string
}

variable "cluster_name" {
  type = string
}

variable "namespace" {
  type = string
}

variable "service_account" {
  type = string
}

variable "secret_arns" {
  type = set(string)
  validation {
    condition = length(var.secret_arns) > 0 && alltrue([
      for arn in var.secret_arns : can(regex("^arn:aws[^:]*:secretsmanager:[a-z0-9-]+:[0-9]{12}:secret:[a-zA-Z0-9/_+=.@-]+$", arn))
    ])
    error_message = "Supply explicit Secrets Manager secret ARNs without wildcards."
  }
}

variable "kms_key_arns" {
  type    = set(string)
  default = []
  validation {
    condition = alltrue([
      for arn in var.kms_key_arns : can(regex("^arn:aws[^:]*:kms:[a-z0-9-]+:[0-9]{12}:key/[a-zA-Z0-9-]+$", arn))
    ])
    error_message = "Supply explicit KMS key ARNs without wildcards."
  }
}
