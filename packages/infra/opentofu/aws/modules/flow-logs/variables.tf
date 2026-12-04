variable "name" {
  type = string
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,23}$", var.name)) && !endswith(var.name, "-")
    error_message = "Use a 3–24 character lowercase resource prefix, without a trailing hyphen."
  }
}

variable "region" {
  type = string
}

variable "enable_vpc_flow_logs" {
  type        = bool
  default     = true
  description = "Capture accepted and rejected VPC traffic metadata in CloudWatch Logs (chargeable)."
}

variable "flow_log_retention_days" {
  type    = number
  default = 30
  validation {
    condition     = contains([7, 14, 30, 60, 90, 180, 365], var.flow_log_retention_days)
    error_message = "Choose 7, 14, 30, 60, 90, 180 or 365 days."
  }
}

variable "flow_log_kms_key_arn" {
  type        = string
  default     = null
  description = "Optional existing regional KMS key with a CloudWatch Logs key policy."
}

variable "vpc_id" {
  type = string
}
