variable "bucket_name" {
  type = string
}

variable "kms_key_arn" {
  type = string
}

variable "noncurrent_retention_days" {
  type    = number
  default = 90
  validation {
    condition     = var.noncurrent_retention_days >= 30 && floor(var.noncurrent_retention_days) == var.noncurrent_retention_days
    error_message = "Retain noncurrent versions for at least 30 days."
  }
}
